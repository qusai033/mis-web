#include <Arduino.h>
#include <ArduinoBLE.h>

#define SERVICE_UUID        "4fafc201-1fb5-459e-8fcc-c5c9c331914b"
#define CHARACTERISTIC_UUID "beb5483e-36e1-4688-b7f5-ea07361b26a8"

BLEService ledService(SERVICE_UUID);
BLEByteCharacteristic ledCharacteristic(
  CHARACTERISTIC_UUID,
  BLERead | BLEWrite | BLENotify
);

uint8_t ledState = LOW;

void setup() {
  Serial.begin(115200);
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, ledState);

  if (!BLE.begin()) {
    Serial.println("Failed to initialize BLE.");
    while (true) {
      delay(1000);
    }
  }

  BLE.setLocalName("NanoBLE");
  BLE.setDeviceName("NanoBLE");
  BLE.setAdvertisedService(ledService);
  ledService.addCharacteristic(ledCharacteristic);
  BLE.addService(ledService);
  ledCharacteristic.writeValue(ledState);
  BLE.advertise();

  Serial.println("Advertising NanoBLE LED service; waiting for 0/1 writes.");
}

void loop() {
  BLE.poll();

  if (!ledCharacteristic.written()) {
    return;
  }

  const uint8_t requestedState = ledCharacteristic.value();
  if (requestedState != LOW && requestedState != HIGH) {
    ledCharacteristic.writeValue(ledState);
    Serial.println("Invalid LED value; write uint8 0 or 1.");
    return;
  }

  ledState = requestedState;
  digitalWrite(LED_BUILTIN, ledState);
  ledCharacteristic.writeValue(ledState);
  Serial.println(ledState == HIGH ? "LED on" : "LED off");
}