#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <DHT.h>

// 1. Wi-Fi (Wokwi)
const char* ssid = "Wokwi-GUEST";
const char* password = "";

// 2. Your Exact Vercel Backend Endpoint
const char* serverUrl = "https://agrivoice-iot.vercel.app/api/iot/readings";

// 3. Hardware Device ID
const char* DEVICE_ID = "ESP32-FARM-01";

// 4. Pins & Sensor Type
#define SOIL_PIN 34
#define DHT_PIN 4
#define DHT_TYPE DHT22
#define RELAY_PIN 26
#define PIR_PIN 27
#define BUZZER_PIN 25

DHT dht(DHT_PIN, DHT_TYPE);

const int DRY_VALUE = 3200;
const int WET_VALUE = 1400;

unsigned long lastSend = 0;
unsigned long alarmUntil = 0;
unsigned long lastMotion = 0;
bool motionEvent = false;
bool buzzerOn = false;

void buzz(bool on) {
  if (on == buzzerOn) return;
  buzzerOn = on;
  if (on) tone(BUZZER_PIN, 1000);
  else noTone(BUZZER_PIN);
}

void sendData(bool motion) {
  int rawSoil = analogRead(SOIL_PIN);
  int soilMoisture = map(rawSoil, DRY_VALUE, WET_VALUE, 0, 100);
  soilMoisture = constrain(soilMoisture, 0, 100);

  float temperature = dht.readTemperature();
  float humidity = dht.readHumidity();

  if (isnan(temperature) || isnan(humidity)) {
    temperature = 28.5;
    humidity = 65.0;
  }

  String pumpStatus = "OFF";
  if (soilMoisture < 35) {
    digitalWrite(RELAY_PIN, HIGH);
    pumpStatus = "ON";
  } else {
    digitalWrite(RELAY_PIN, LOW);
  }

  float soilPh = 6.8;

  Serial.println("Moisture: " + String(soilMoisture) + "% | Temp: " + String(temperature, 1) + "C | Pump: " + pumpStatus + " | Motion: " + String(motion ? 1 : 0));

  if (WiFi.status() == WL_CONNECTED) {
    WiFiClientSecure client;
    client.setInsecure();

    HTTPClient http;
    http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);
    http.begin(client, serverUrl);
    http.addHeader("Content-Type", "application/json");

    String jsonPayload = "{";
    jsonPayload += "\"device_id\":\"" + String(DEVICE_ID) + "\",";
    jsonPayload += "\"temperature\":" + String(temperature, 1) + ",";
    jsonPayload += "\"humidity\":" + String(humidity, 1) + ",";
    jsonPayload += "\"soil_moisture\":" + String(soilMoisture) + ",";
    jsonPayload += "\"ph\":" + String(soilPh, 1) + ",";
    jsonPayload += "\"pump_status\":\"" + pumpStatus + "\"";
    jsonPayload += "}";

    int httpCode = http.POST(jsonPayload);
    Serial.println("POST /api/iot/readings -> HTTP " + String(httpCode));
    if (httpCode > 0) {
      Serial.println(http.getString());
    }
    http.end();
  }
}

void setup() {
  Serial.begin(115200);
  dht.begin();

  pinMode(RELAY_PIN, OUTPUT);
  digitalWrite(RELAY_PIN, LOW);

  pinMode(PIR_PIN, INPUT);
  pinMode(BUZZER_PIN, OUTPUT);

  WiFi.begin(ssid, password, 6);
  Serial.print("Connecting to WiFi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\nConnected!");
}

void loop() {
  unsigned long now = millis();

  // Direct PIR trigger: 1 click rings the buzzer immediately
  if (digitalRead(PIR_PIN) == HIGH && (lastMotion == 0 || now - lastMotion > 15000)) {
    lastMotion = now;
    alarmUntil = now + 4000;
    motionEvent = true;
    Serial.println("MOTION DETECTED - Buzzer ON");
  }

  buzz(now < alarmUntil);

  if (motionEvent || now - lastSend >= 5000) {
    lastSend = now;
    sendData(motionEvent);
    motionEvent = false;
  }

  delay(50);
}
