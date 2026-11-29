#pragma once
// secrets.example.h — Template for firmware/include/secrets.h (gitignored).
//
// The gateway authenticates to AWS IoT Core with mutual TLS. It needs three
// PEM-encoded credentials plus the endpoint, Wi-Fi SSID, and password:
//     AWS_ROOT_CA     — Amazon Root CA 1 (verifies the broker's certificate)
//     AWS_DEVICE_CERT — Device certificate issued by AWS IoT (proves device identity)
//     AWS_PRIVATE_KEY — Matching private key for the device certificate
// Generate the private key on the hardware computer and never commit it.
// See docs/HARDWARE_HANDOFF.md for the full provisioning steps.
//
// Instructions: Copy this file to secrets.h, fill in real values, and flash.
// Do not paste real secrets into chat.
#define WIFI_SSID      "YOUR_2_4_GHZ_WIFI_NAME"
#define WIFI_PASSWORD  "YOUR_WIFI_PASSWORD"
#define AWS_IOT_ENDPOINT "YOUR_ENDPOINT-ats.iot.us-east-2.amazonaws.com"
#define GATEWAY_ID     "gw-01"
static const char AWS_ROOT_CA[] = R"PEM(
PASTE_COMPLETE_AMAZON_ROOT_CA_1_PEM
)PEM";
static const char AWS_DEVICE_CERT[] = R"PEM(
PASTE_COMPLETE_DEVICE_CERTIFICATE_PEM
)PEM";
static const char AWS_PRIVATE_KEY[] = R"PEM(
PASTE_COMPLETE_DEVICE_PRIVATE_KEY_PEM
)PEM";
