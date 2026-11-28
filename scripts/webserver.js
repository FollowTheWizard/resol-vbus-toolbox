/// Starts a webserver.
///
/// Other scripts can extend that webserver by adding routes or extending the
/// configuration.

const os = require('os');
const crypto = require('crypto');

const server = require('server');


const { get, socket } = server.router;
const { status } = server.reply;

const config = $.getScriptConfig('webserver', () => ({

    options: {

        security: {},

        socket: {
            path: '/websocket',
        },

    },

    routes: [],

}));

function isLoopbackAddress(address) {
    return address === '127.0.0.1' ||
        address === '::1' ||
        address === '::ffff:127.0.0.1';
}

function hasValidBasicAuth(request) {
    const username = process.env.WEBSERVER_USERNAME;
    const password = process.env.WEBSERVER_PASSWORD;
    if (!username || !password) {
        return false;
    }

    const authorization = request.headers && request.headers.authorization;
    if (!authorization || !authorization.toLowerCase().startsWith('basic ')) {
        return false;
    }

    let credentials;
    try {
        credentials = Buffer.from(authorization.slice(6), 'base64').toString('utf8');
    } catch (_) {
        return false;
    }

    const separator = credentials.indexOf(':');
    if (separator < 0) {
        return false;
    }

    const suppliedUsername = credentials.slice(0, separator);
    const suppliedPassword = credentials.slice(separator + 1);
    const usernameMatches = suppliedUsername.length === username.length &&
        crypto.timingSafeEqual(
            Buffer.from(suppliedUsername),
            Buffer.from(username),
        );
    const passwordMatches = suppliedPassword.length === password.length &&
        crypto.timingSafeEqual(
            Buffer.from(suppliedPassword),
            Buffer.from(password),
        );
    return usernameMatches && passwordMatches;
}

function isAuthorizedRequest(request) {
    const remoteAddress = request.socket && request.socket.remoteAddress;
    return isLoopbackAddress(remoteAddress) || hasValidBasicAuth(request);
}

async function handleV1GetCurrentPackets(ctx) {
    if (!isAuthorizedRequest(ctx.req)) {
        ctx.res.setHeader('WWW-Authenticate', 'Basic realm="VBus Toolbox"');
        return status(401).type('text/plain').send('Unauthorized');
    }

    const packets = $.getSortedPackets();

    const reply = {
        timestamp: Date.now(),
        packets: packets.map(packet => {
            const packetSpec = $.specification.getPacketSpecification(packet);

            const packetFields = $.specification.getPacketFieldsForHeaders([ packet ]);

            return {
                packetId: packetSpec.packetId,
                timestamp: +packet.timestamp,
                channel: packet.channel,
                destinationAddress: packet.destinationAddress,
                sourceAddress: packet.sourceAddress,
                command: packet.command,
                frameCount: packet.frameCount,
                frameData: packet.frameData.slice(0, packet.frameCount * 4).toString('base64'),
                fullName: packetSpec.fullName,
                fields: packetFields.map(pf => {
                    return {
                        id: pf.id,
                        fieldId: pf.packetFieldSpec.fieldId,
                        rawValue: pf.rawValue,
                        textValue: pf.formatTextValue(false),
                        name: pf.name,
                        unitCode: pf.packetFieldSpec.type.unit.unitCode,
                        unitText: pf.packetFieldSpec.type.unit.unitText,
                    };
                }),
            };
        }),
    };

    return status(200).json(reply);
}

const socketConnectHandlers = [];
const socketMessageHandlers = [];

async function handleWebsocketConnect(ctx) {
    const handshake = ctx.socket && ctx.socket.handshake;
    const remoteAddress = handshake && handshake.address;
    if (!isLoopbackAddress(remoteAddress) && !hasValidBasicAuth({
        headers: handshake && handshake.headers,
    })) {
        ctx.socket.disconnect(true);
        return;
    }

    // console.log('connect', ctx);
    for (const handler of socketConnectHandlers) {
        handler(ctx);
    }
}

async function handleWebsocketMessage(ctx) {
    // console.log('message', ctx);
    for (const handler of socketMessageHandlers) {
        handler(ctx);
    }
}

config.routes.push([
    get('/webserver/api/v1/get-current-packets', handleV1GetCurrentPackets),
    socket('connect', handleWebsocketConnect),
    socket('message', handleWebsocketMessage),
]);

const service = $.registerService('webserver', {

    server,

    options: config.options,

    routes: config.routes,

    authorizeRequest: isAuthorizedRequest,

    unauthorized: () => status(401).type('text/plain').send('Unauthorized'),

    onSocketConnect: (handler) => {
        socketConnectHandlers.push(handler);
    },

    onSocketMessage: (handler) => {
        socketMessageHandlers.push(handler);
    },

    socketEmit: (type, data) => {
        app.io.emit(type, data);
    },

});

await $.connect();

const routes = $.utils.flatten(service.routes);

const app = await server(service.options, routes);

const { port } = app.options;

$.log(`Webserver running on port ${port}...`);

const addressesByInterface =  os.networkInterfaces();
for (const iface of Object.keys(addressesByInterface)) {
    const addresses = addressesByInterface [iface];
    for (const address of addresses) {
        if (address.family === 'IPv4') {
            $.log(`- http://${address.address}:${port}/`);
        } else if ((address.family === 'IPv6') && (address.scopeid === 0)) {
            $.log(`- http://[${address.address}]:${port}/`);
        }
    }
}
