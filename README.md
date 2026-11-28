# resol-vbus-toolbox

A scripting environment to interact with the RESOL VBus.


## Features

- Supports connecting to RESOL VBus using TCP/IP or serial port
- Supports scripting


## Setup

```
# Clone the repo
git clone https://github.com/danielwippermann/resol-vbus-toolbox

# Install dependencies
cd resol-vbus-toolbox
npm install

# Run it to check whether the setup was successful
bin/resol-vbus-toolbox --help
```

## Running in Docker

The image `ivuehl/resol-vbus-toolbox:latest` runs the MQTT publisher and is
published to Docker Hub for `linux/amd64`, `linux/arm64`, and `linux/arm/v7`.
Docker automatically selects the matching image for your host. The repository
includes two Compose configurations:

- `docker-compose.yml` builds the image locally and starts a Mosquitto broker
  alongside it.
- `docker-compose.truenas.yml` pulls the published image and connects it to an
  existing MQTT broker.

Both configurations expect a USB VBus adapter. If your adapter uses a
different device path, update the host and container paths in the selected
Compose file.

### Local broker

From the repository directory, set MQTT credentials and start the services:

```
export MQTT_USERNAME='mqtt-user'
export MQTT_PASSWORD='choose-a-strong-password'
docker compose up -d --build
```

The credentials are used by both Mosquitto and the publisher. Compose fails
when either variable is missing. To view publisher and broker logs:

```
docker compose logs -f resol-vbus
docker compose logs -f mqtt
```

The broker is available only on the private Compose network; its ports are
not published on the host. This setup uses unencrypted MQTT within that
network. Do not expose the broker externally without configuring TLS and
appropriate network restrictions. Stop the services with
`docker compose down`; named volumes retain Mosquitto data and logs.

### Existing MQTT broker (for example, TrueNAS)

The TrueNAS Compose file connects to an MQTT broker you manage. Configure the
URL and credentials in the environment before starting it:

```
export MQTT_URL='mqtts://broker.example:8883'
export MQTT_USERNAME='mqtt-user'
export MQTT_PASSWORD='choose-a-strong-password'
docker compose -f docker-compose.truenas.yml up -d
```

Update the default VBus device path in `docker-compose.truenas.yml` if needed.
Use `mqtts://` for remote brokers so credentials and telemetry are encrypted.
For a broker using a private certificate authority, set `MQTT_CA_CERT` to the
certificate path inside the container and add a read-only mount to the
`resol-vbus` service. For example, mount the host certificate and set
`MQTT_CA_CERT` to `/run/certs/mqtt-ca.crt`:

```
volumes:
  - /path/on/host/ca.crt:/run/certs/mqtt-ca.crt:ro
```

Keep credentials out of the Compose file and source control.

View logs with `docker compose -f docker-compose.truenas.yml logs -f`; update
the published image with:

```
docker compose -f docker-compose.truenas.yml pull
docker compose -f docker-compose.truenas.yml up -d
```


## Usage

```
❯ bin/resol-vbus-toolbox --help
USAGE: resol-vbus-toolbox <... options ...>

GENERAL OPTIONS:
  --help                   Print this usage message
  --config <FILENAME>      Load configuration from file
  --vsf <FILENAME>         Load VBus specification from file
  --script <FILENAME>      Load script from file (can be used more than once)
  --repl                   Start a Read-Eval-Print-Loop

TCP CONNECTION OPTIONS:
  --host <HOST>            IP address or host name to connect to
  --port <PORT>            Port number to connect to (default: 7053)
  --viaTag <VIATAG>        Via tag to connect to (only usable on VBus.net)
  --password <PASSWORD>    Password used to authenticate
  --channel <CHANNEL>      VBus channel to connect to

SERIAL PORT CONNECTION OPTIONS:
  --path <PATH>            Name of the serial port to connect to
```


### Choosing your connection

If you want to use a VBus-over-TCP device like a datalogger or communications
module, you can pass the `--host` and `--password` options as well as
optionally the `--port`, `--viaTag` and `--channel` options like in the
following example:

```
❯ bin/resol-vbus-toolbox --host 192.168.178.200 --password vbus <... other options ...>
```

If you want to use a serial-port-based VBus device like a VBus/USB adapter, you
can pass the `--path` option, like in the following example:

```
❯ bin/resol-vbus-toolbox --path /dev/tty.usbmodem101 <... other options ...>
```

If you do not want to connect to a real VBus topology you can choose the
virtual VBus that only exchanges traffic between the loaded scripts:

```
❯ bin/resol-vbus-toolbox --virtual <... other options ...>
```


### Loading scripts

Scripts can be loaded by passing their filenames on the command line using the
`--script` option:

```
❯ bin/resol-vbus-toolbox <... other options ...> --script script1.js --script script2.js
```

The `scripts` directory of this repo contains several example scripts to use:

- `scripts/discovery-client.js`: Discovers RESOL's LAN connected devices on local networks
- `scripts/discovery-service.js`: Provides service to allow being discovered
- `scripts/dump-config-file.js`: Dump current config as a template for a configuration file
- `scripts/dump-packet-fields.js`: Prints a list of known packet field IDs received over the VBus
- `scripts/dump-packet-ids.js`: Print a list of packet IDs received over the VBus
- `scripts/dump-replay-script.js`: Convert incoming VBus traffic to script for later replay
- `scripts/em-simulator.js`: Simulates extension modules (EM)
- `scripts/get-changeset-id.js`: Reads the changeset ID from the VBus controller
- `scripts/load-monitor.js`: Show the load on the VBus
- `scripts/mqtt-publisher.js`: Publish VBus values to MQTT
- `scripts/text-logger.js`: Log VBus values to text files
- `scripts/vbus-logger.js`: Log VBus packets to binary files
- `scripts/webserver.js`: Provide a webserver, can be extended by other scripts

### Securing MQTT and the webserver

The MQTT and webserver deployments require explicit authentication for remote
access. Set both webserver credentials before starting a network-visible
webserver:

```
WEBSERVER_USERNAME=<username> WEBSERVER_PASSWORD=<password> \
  bin/resol-vbus-toolbox --script scripts/webserver.js
```

The webserver permits loopback access without credentials. Remote HTTP and
WebSocket clients must authenticate with HTTP Basic credentials.

For MQTT, use `mqtts://` and provide `MQTT_USERNAME`, `MQTT_PASSWORD`, and
optionally `MQTT_CA_CERT` for a private certificate authority:

```
MQTT_URL=mqtts://broker.example:8883 \
MQTT_USERNAME=<username> \
MQTT_PASSWORD=<password> \
MQTT_CA_CERT=/path/to/ca.crt \
  bin/resol-vbus-toolbox --script scripts/mqtt-publisher.js
```


### Using a configuration file

Most command line options can also be provided using a configuration file.

You can use the `dump-config-file.js` script to generate a config file template
based on your current command line options which is printed to standard output:

```
❯ bin/resol-vbus-toolbox <... other options ...> --script scripts/dump-config-file.js
[scripts/dump-config-file.js] Dump of current config:
module.exports = {
  connectionClassName: 'TcpConnection',
  connectionOptions: { host: '192.168.180.160', password: 'vbus' },
  vsfFilename: null,
  scriptFilenames: [ 'scripts/dump-config-file.js' ],
  repl: false,
  scriptConfigMap: {}
};
```

Copy that dumped config file template, store it in a dedicated file (in the
example below that is called `my-config-1.js`), edit it if necessary and then
run the tool just using the `--config <filename>` option:

```
❯ bin/resol-vbus-toolbox --config my-config-1.js <... other options ...>
```


## Contributors


## Legal Notices

RESOL, VBus, VBus.net and others are trademarks or registered trademarks
of RESOL - Elektronische Regelungen GmbH.

All other trademarks are the property of their respective owners.


## License

The MIT License (MIT)

Copyright (c) 2023-present, Daniel Wippermann.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
