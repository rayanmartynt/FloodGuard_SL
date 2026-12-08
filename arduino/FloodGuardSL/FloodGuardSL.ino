#include <WiFiS3.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

// ==========================================
// FLOODGUARD SL - ARDUINO UNO R4 WIFI
// ==========================================

// ---------- WIFI SETTINGS ----------
char WIFI_SSID[] = "R._.t1ny";
char WIFI_PASSWORD[] = "10203040";

// ---------- NEXT.JS DASHBOARD SETTINGS ----------
// Example: your-project.vercel.app
const char SERVER[] = "YOUR-DASHBOARD-DOMAIN";
const int SERVER_PORT = 443;
const char API_PATH[] = "/api/iot/readings";

const char DEVICE_ID[] = "FGSL-001";
const char DEVICE_API_KEY[] = "YOUR_DEVICE_API_KEY";

// ---------- LCD SETTINGS ----------
LiquidCrystal_I2C lcd(0x27, 16, 2);

// If the LCD does not display text, check its I2C
// address. Some backpacks use 0x3F instead of 0x27.

// ---------- SENSOR PINS ----------
const int TRIG_PIN = 9;
const int ECHO_PIN = 10;
const int WATER_SENSOR_PIN = A1;

// ---------- LED PINS ----------
const int GREEN_LED = 3;
const int YELLOW_LED = 4;
const int RED_LED = 5;

// ---------- BUZZER CONTROL ----------
const int BUZZER_PIN = 6;

// ---------- WATER LEVEL SETTINGS ----------
// Measure from the ultrasonic sensor face to
// the bottom of your test container/channel.
const float SENSOR_HEIGHT_CM = 50.0;

// Initial demonstration thresholds.
// Calibrate these for the actual location.
const float WARNING_LEVEL_CM = 25.0;
const float CRITICAL_LEVEL_CM = 40.0;

// ---------- WATER CONTACT SENSOR ----------
// These are starting values, not universal values.
// Adjust after testing your own sensor.
const int WATER_WET_THRESHOLD = 300;

// true: higher analog value means wet.
// Change to false if your sensor reads lower when wet.
const bool WET_WHEN_ABOVE = true;

// ---------- TIMING ----------
const unsigned long UPLOAD_INTERVAL = 10000;
const unsigned long LCD_INTERVAL = 1000;

unsigned long lastUpload = 0;
unsigned long lastLCDUpdate = 0;

// ---------- SENSOR VARIABLES ----------
float distanceCM = -1;
float waterDepthCM = 0;

int waterSensorValue = 0;
bool waterContact = false;
bool ultrasonicValid = false;

String floodStatus = "NORMAL";

// ---------- WIFI CLIENT ----------
WiFiSSLClient client;

// ==========================================
// SETUP
// ==========================================

void setup() {

  Serial.begin(9600);
  analogReadResolution(10);

  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);

  pinMode(WATER_SENSOR_PIN, INPUT);

  pinMode(GREEN_LED, OUTPUT);
  pinMode(YELLOW_LED, OUTPUT);
  pinMode(RED_LED, OUTPUT);

  pinMode(BUZZER_PIN, OUTPUT);

  allOutputsOff();

  // Initialize LCD
  lcd.init();
  lcd.backlight();

  lcd.setCursor(0, 0);
  lcd.print("FLOODGUARD SL");

  lcd.setCursor(0, 1);
  lcd.print("Starting system");

  Serial.println();
  Serial.println("FLOODGUARD SL");
  Serial.println("Starting system...");

  delay(2000);

  connectWiFi();
}

// ==========================================
// MAIN LOOP
// ==========================================

void loop() {

  // Maintain Wi-Fi connection
  if (WiFi.status() != WL_CONNECTED) {
    connectWiFi();
  }

  // Read sensors
  readWaterLevel();
  readWaterContactSensor();

  // Determine flood status
  calculateFloodStatus();

  // Control physical warning indicators
  updateWarningIndicators();

  // Update LCD
  if (millis() - lastLCDUpdate >= LCD_INTERVAL) {
    lastLCDUpdate = millis();
    updateLCD();
  }

  // Print readings to Serial Monitor
  static unsigned long lastSerial = 0;

  if (millis() - lastSerial >= 2000) {
    lastSerial = millis();
    printSensorReadings();
  }

  // Upload readings to Next.js dashboard
  if (millis() - lastUpload >= UPLOAD_INTERVAL) {
    lastUpload = millis();

    if (WiFi.status() == WL_CONNECTED && ultrasonicValid) {
      sendDataToDashboard();
    }
  }

  delay(100);
}

// ==========================================
// WIFI CONNECTION
// ==========================================

void connectWiFi() {

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Connecting WiFi");

  Serial.println("Connecting to Wi-Fi...");

  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  int attempts = 0;

  while (WiFi.status() != WL_CONNECTED && attempts < 30) {

    delay(500);
    Serial.print(".");

    attempts++;
  }

  lcd.clear();

  if (WiFi.status() == WL_CONNECTED) {

    Serial.println();
    Serial.println("Wi-Fi connected!");

    Serial.print("IP address: ");
    Serial.println(WiFi.localIP());

    lcd.setCursor(0, 0);
    lcd.print("WiFi Connected");

    lcd.setCursor(0, 1);
    lcd.print("System Online");

  } else {

    Serial.println();
    Serial.println("Wi-Fi connection failed.");

    lcd.setCursor(0, 0);
    lcd.print("WiFi Failed");

    lcd.setCursor(0, 1);
    lcd.print("Check settings");
  }

  delay(2000);
}

// ==========================================
// HC-SR04 ULTRASONIC SENSOR
// ==========================================

void readWaterLevel() {

  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);

  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);

  digitalWrite(TRIG_PIN, LOW);

  unsigned long duration =
    pulseIn(ECHO_PIN, HIGH, 30000);

  if (duration == 0) {

    ultrasonicValid = false;
    distanceCM = -1;

    Serial.println("HC-SR04: No echo received");

    return;
  }

  distanceCM = duration * 0.0343 / 2.0;

  // Reject measurements outside practical range
  if (distanceCM < 2 || distanceCM > 400) {

    ultrasonicValid = false;
    return;
  }

  ultrasonicValid = true;

  waterDepthCM = SENSOR_HEIGHT_CM - distanceCM;

  if (waterDepthCM < 0) {
    waterDepthCM = 0;
  }
}

// ==========================================
// WATER CONTACT SENSOR
// ==========================================

void readWaterContactSensor() {

  waterSensorValue = analogRead(WATER_SENSOR_PIN);

  if (WET_WHEN_ABOVE) {

    waterContact =
      waterSensorValue >= WATER_WET_THRESHOLD;

  } else {

    waterContact =
      waterSensorValue <= WATER_WET_THRESHOLD;
  }
}

// ==========================================
// FLOOD STATUS CALCULATION
// ==========================================

void calculateFloodStatus() {

  if (!ultrasonicValid) {

    floodStatus = "SENSOR ERROR";
    return;
  }

  if (waterDepthCM >= CRITICAL_LEVEL_CM) {

    floodStatus = "CRITICAL";

  } else if (waterDepthCM >= WARNING_LEVEL_CM) {

    floodStatus = "WARNING";

  } else {

    floodStatus = "NORMAL";
  }
}

// ==========================================
// LED AND BUZZER CONTROL
// ==========================================

void allOutputsOff() {

  digitalWrite(GREEN_LED, LOW);
  digitalWrite(YELLOW_LED, LOW);
  digitalWrite(RED_LED, LOW);

  digitalWrite(BUZZER_PIN, LOW);
}

void updateWarningIndicators() {

  allOutputsOff();

  if (!ultrasonicValid) {
    return;
  }

  if (floodStatus == "NORMAL") {

    digitalWrite(GREEN_LED, HIGH);

  } else if (floodStatus == "WARNING") {

    digitalWrite(YELLOW_LED, HIGH);

  } else if (floodStatus == "CRITICAL") {

    digitalWrite(RED_LED, HIGH);

    // Buzzer is controlled through the transistor.
    digitalWrite(BUZZER_PIN, HIGH);
  }
}

// ==========================================
// LCD DISPLAY
// ==========================================

void updateLCD() {

  lcd.clear();

  if (!ultrasonicValid) {

    lcd.setCursor(0, 0);
    lcd.print("CHECK HC-SR04");

    lcd.setCursor(0, 1);
    lcd.print("Wiring / Power");

    return;
  }

  lcd.setCursor(0, 0);
  lcd.print("Depth:");

  lcd.print(waterDepthCM, 1);
  lcd.print("cm");

  lcd.setCursor(0, 1);

  lcd.print(floodStatus);

  if (WiFi.status() == WL_CONNECTED) {

    lcd.setCursor(12, 1);
    lcd.print("WIFI");

  } else {

    lcd.setCursor(12, 1);
    lcd.print("NO-W");
  }
}

// ==========================================
// SERIAL MONITOR
// ==========================================

void printSensorReadings() {

  Serial.println("--------------------------");

  Serial.print("Ultrasonic valid: ");
  Serial.println(ultrasonicValid ? "YES" : "NO");

  Serial.print("Distance: ");
  Serial.print(distanceCM);
  Serial.println(" cm");

  Serial.print("Water depth: ");
  Serial.print(waterDepthCM);
  Serial.println(" cm");

  Serial.print("Water sensor value: ");
  Serial.println(waterSensorValue);

  Serial.print("Water contact: ");
  Serial.println(waterContact ? "WET" : "DRY");

  Serial.print("Flood status: ");
  Serial.println(floodStatus);

  Serial.print("Wi-Fi: ");
  Serial.println(
    WiFi.status() == WL_CONNECTED ? "CONNECTED" : "DISCONNECTED"
  );

  Serial.println("--------------------------");
}

// ==========================================
// SEND SENSOR DATA TO NEXT.JS DASHBOARD
// ==========================================

void sendDataToDashboard() {

  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("Upload cancelled: Wi-Fi disconnected.");
    return;
  }

  Serial.println("Connecting to dashboard...");

  if (!client.connect(SERVER, SERVER_PORT)) {

    Serial.println("Dashboard connection failed.");
    client.stop();

    return;
  }

  // Construct JSON payload
  String payload = "{";

  payload += "\"device_id\":\"";
  payload += DEVICE_ID;
  payload += "\",";

  payload += "\"api_key\":\"";
  payload += DEVICE_API_KEY;
  payload += "\",";

  payload += "\"distance_cm\":";
  payload += String(distanceCM, 2);
  payload += ",";

  payload += "\"water_depth_cm\":";
  payload += String(waterDepthCM, 2);
  payload += ",";

  payload += "\"water_sensor_value\":";
  payload += String(waterSensorValue);
  payload += ",";

  payload += "\"water_contact\":";
  payload += (waterContact ? "true" : "false");
  payload += ",";

  payload += "\"sensor_status\":\"online\"";

  payload += "}";

  // Send HTTPS POST request
  client.println("POST " + String(API_PATH) + " HTTP/1.1");

  client.print("Host: ");
  client.println(SERVER);

  client.println("Content-Type: application/json");

  client.print("Content-Length: ");
  client.println(payload.length());

  client.println("Connection: close");
  client.println();

  client.println(payload);

  Serial.println("Data sent:");
  Serial.println(payload);

  // Read server response
  unsigned long timeout = millis();

  while (client.connected() && millis() - timeout < 8000) {

    while (client.available()) {

      String response = client.readStringUntil('\n');

      Serial.println(response);

      timeout = millis();
    }
  }

  client.stop();

  Serial.println("Dashboard request completed.");
}