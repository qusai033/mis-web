#include <Arduino.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>

#define SERVICE_UUID        "4fafc201-1fb5-459e-8fcc-c5c9c331914b"
#define CHARACTERISTIC_UUID "beb5483e-36e1-4688-b7f5-ea07361b26a8"

using namespace std;

constexpr uint8_t LED_PIN = 15;

class WriteHandler : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *characteristic) override {
    string value = characteristic->getValue();
    Serial.println(value.c_str());

    uint8_t ledState = static_cast<uint8_t>(
      static_cast<unsigned char>(value[0])
    );
    if (ledState != 0 && ledState != 1) {
      Serial.println("Invalid value; write uint8 0 or 1.");
      return;
    }

    digitalWrite(LED_PIN, ledState);
    characteristic->setValue(&ledState, sizeof(ledState));
    characteristic->notify();
    Serial.println(ledState == 1 ? "LED on" : "LED off");
  }
};


void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(LED_PIN, LOW);

  BLEDevice::init("ESP32 BLE Test");

  BLEServer *server = BLEDevice::createServer();
  BLEService *service = server->createService(SERVICE_UUID);

  BLECharacteristic *characteristic = service->createCharacteristic(
    CHARACTERISTIC_UUID,
    BLECharacteristic::PROPERTY_READ |
    BLECharacteristic::PROPERTY_WRITE |
    BLECharacteristic::PROPERTY_NOTIFY
  );

  characteristic->addDescriptor(new BLE2902());
  characteristic->setCallbacks(new WriteHandler());
  uint8_t ledState = LOW;
  characteristic->setValue(&ledState, sizeof(ledState));

  service->start();
  server->getAdvertising()->addServiceUUID(SERVICE_UUID);
  server->getAdvertising()->start();

  Serial.println("BLE advertising; connect with a BLE app.");
}

void loop() {
  delay(1000);
}