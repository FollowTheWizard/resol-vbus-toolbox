# Build stage
FROM node:20-bookworm-slim AS builder

WORKDIR /app

# Copy package files
COPY package.json yarn.lock ./

# Install dependencies
RUN yarn install --frozen-lockfile

# Copy source code
COPY . .

# Runtime stage
FROM node:20-bookworm-slim

WORKDIR /app

# Install tini for proper signal handling
RUN apt-get update && \
    apt-get install -y --no-install-recommends tini && \
    rm -rf /var/lib/apt/lists/*

# Copy built app from builder
COPY --from=builder /app /app

# Create a non-root user
RUN groupadd --system --gid 1001 nodejs && \
    useradd --system --uid 1001 --gid nodejs --create-home nodejs

USER nodejs

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD node -e "require('fs').accessSync('/tmp/healthy')" || exit 1

# Use tini to handle signals properly
ENTRYPOINT ["/sbin/tini", "--"]

# Default command - runs mqtt-publisher script with USB serial path and MQTT credentials from env vars
CMD ["sh", "-c", "exec node bin/resol-vbus-toolbox --path \"${VBUS_PATH:-/dev/ttyUSB0}\" --script scripts/mqtt-publisher.js"]
