#!/usr/bin/env bash
# Install Lobster as a systemd service. Run from the repo root on the Pi:
#   sudo ./deploy/install-systemd.sh
set -euo pipefail

SERVICE_NAME=lobster
UNIT_SRC="$(cd "$(dirname "$0")" && pwd)/lobster.service"
UNIT_DST=/etc/systemd/system/${SERVICE_NAME}.service

INSTALL_DIR="$(cd "$(dirname "$0")/.." && pwd)"
RUN_USER="${SUDO_USER:-$(id -un)}"

if [[ "${RUN_USER}" == "root" ]]; then
  echo "Refusing to install service as root user. Re-run with sudo from a normal user account." >&2
  exit 1
fi

if [[ ! -f "${INSTALL_DIR}/.env" ]]; then
  echo "Missing ${INSTALL_DIR}/.env — copy your .env into place before installing." >&2
  exit 1
fi

NODE_BIN="$(command -v node || true)"
if [[ -z "${NODE_BIN}" ]]; then
  echo "node not found on PATH" >&2
  exit 1
fi

echo "Installing ${SERVICE_NAME}.service"
echo "  user:    ${RUN_USER}"
echo "  workdir: ${INSTALL_DIR}"
echo "  node:    ${NODE_BIN}"

sed \
  -e "s|__USER__|${RUN_USER}|g" \
  -e "s|__INSTALL_DIR__|${INSTALL_DIR}|g" \
  -e "s|/usr/bin/node|${NODE_BIN}|g" \
  "${UNIT_SRC}" | sudo tee "${UNIT_DST}" > /dev/null

# .env contains secrets — make sure only the service user can read it.
chmod 600 "${INSTALL_DIR}/.env"
chown "${RUN_USER}:${RUN_USER}" "${INSTALL_DIR}/.env"

sudo systemctl daemon-reload
sudo systemctl enable --now "${SERVICE_NAME}"

echo
echo "Installed and started. Useful commands:"
echo "  sudo systemctl status ${SERVICE_NAME}"
echo "  sudo journalctl -u ${SERVICE_NAME} -f"
echo "  sudo systemctl restart ${SERVICE_NAME}"
