#pragma once
// Copy to secrets.h, which is gitignored. Do not paste real secrets into chat.
#define WIFI_SSID "YOUR_2_4_GHZ_WIFI_NAME"
#define WIFI_PASSWORD "YOUR_WIFI_PASSWORD"
#define AWS_IOT_ENDPOINT "YOUR_ENDPOINT-ats.iot.us-east-2.amazonaws.com"
#define GATEWAY_ID "gw-01"
static const char AWS_ROOT_CA[] = R"PEM(
PASTE_COMPLETE_AMAZON_ROOT_CA_1_PEM
)PEM";
static const char AWS_DEVICE_CERT[] = R"PEM(
PASTE_COMPLETE_DEVICE_CERTIFICATE_PEM
)PEM";
static const char AWS_PRIVATE_KEY[] = R"PEM(
PASTE_COMPLETE_DEVICE_PRIVATE_KEY_PEM
)PEM";
