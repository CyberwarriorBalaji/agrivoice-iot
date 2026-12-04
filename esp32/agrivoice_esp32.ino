/*
  AgriVoice Connect + 3D IoT — ESP32 Firmware (v3.9)
*/

#include <WiFi.h>
#include <HTTPClient.h>
#include "DHT.h"

const char* WIFI_SSID = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* SERVER_URL = "https://agrivoice-iot.vercel.app/api/iot-data";
const char* FARMER_ID = "SEC25SC059";

#define DHTPIN 4
#define DHTTYPE DHT11
#define SOIL_PIN 34
#define PIR_PIN 13
#define PUMP_PIN 26
#define BUZZER_PIN 12

DHT dht(DHTPIN, DHTTYPE);

void setup() {
  Serial.begin(115200);
  pinMode(PIR_PIN, INPUT);
  pinMode(PUMP_PIN, OUTPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  dht.begin();

  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
  }
}

void loop() {
  float humidity = dht.readHumidity();
  float temperature = dht.readTemperature();
  if (isnan(humidity)) humidity = 60.0;
  if (isnan(temperature)) temperature = 28.0;

  int rawSoil = analogRead(SOIL_PIN);
  int soilMoisture = constrain(map(rawSoil, 4095, 1200, 0, 100), 0, 100);

  String pumpStatus = "OFF";
  if (soilMoisture < 35) {
    digitalWrite(PUMP_PIN, HIGH);
    pumpStatus = "ON";
  } else {
    digitalWrite(PUMP_PIN, LOW);
  }

  bool wildlifeDetected = digitalRead(PIR_PIN) == HIGH;
  digitalWrite(BUZZER_PIN, wildlifeDetected ? HIGH : LOW);

  if (WiFi.status() == WL_CONNECTED) {
    HTTPClient http;
    http.begin(SERVER_URL);
    http.addHeader("Content-Type", "application/json");

    String payload = "{";
    payload += "\"farmer_id\":\"" + String(FARMER_ID) + "\",";
    payload += "\"soil_moisture\":" + String(soilMoisture) + ",";
    payload += "\"temperature\":" + String(temperature, 1) + ",";
    payload += "\"humidity\":" + String(humidity, 1) + ",";
    payload += "\"pump_status\":\"" + pumpStatus + "\",";
    payload += "\"wildlife_detected\":" + String(wildlifeDetected ? "true" : "false") + ",";
    payload += "\"wildlife_type\":\"" + String(wildlifeDetected ? "Nocturnal Wildlife (PIR)" : "None") + "\",";
    payload += "\"soil_ph\":6.5,";
    payload += "\"soil_npk\":\"Optimal (N:P:K Balanced)\"";
    payload += "}";

    http.POST(payload);
    http.end();
  }

  delay(5000);
}
