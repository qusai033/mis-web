#!/usr/bin/env python3
"""Create local BLE configuration from the three trusted boards' serial addresses."""
import argparse
import os
from pathlib import Path
import re
import secrets


def address(value):
    if not re.fullmatch(r"(?:[0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}", value):
        raise argparse.ArgumentTypeError("use six colon-separated hexadecimal octets")
    value = value.lower()
    if value in {"00:00:00:00:00:00", "ff:ff:ff:ff:ff:ff"}:
        raise argparse.ArgumentTypeError("use a real board address")
    return value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--gateway", type=address, required=True)
    parser.add_argument("--node-01", type=address, required=True)
    parser.add_argument("--node-02", type=address, required=True)
    args = parser.parse_args()
    if len({args.gateway, args.node_01, args.node_02}) != 3:
        parser.error("all three board addresses must be distinct")

    path = Path(__file__).resolve().parents[1] / "firmware/include/ble_secrets.h"
    try:
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        parser.exit(1, "BLE configuration already exists; back it up privately before key rotation.\n")
    with os.fdopen(fd, "w", encoding="ascii") as f:
        f.write(f'''#pragma once
#define MIS_GATEWAY_BLE_ADDRESS "{args.gateway}"
#define MIS_NODE_01_BLE_ADDRESS "{args.node_01}"
#define MIS_NODE_02_BLE_ADDRESS "{args.node_02}"
#define MIS_NODE_01_BLE_KEY "{secrets.token_hex(32)}"
#define MIS_NODE_02_BLE_KEY "{secrets.token_hex(32)}"
''')
    print("Created private firmware/include/ble_secrets.h. Keep it outside Git and the submission.")


if __name__ == "__main__":
    main()
