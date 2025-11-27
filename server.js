const express = require('express');
const { Pool } = require('pg');
const cors = require('cors');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Connect to Render gives DATABASE_URL automatically
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

// Create tables on startup
pool.query(`
  CREATE TABLE IF NOT EXISTS config (
    id SERIAL PRIMARY KEY,
    device_id TEXT,
    kp FLOAT,
    ki FLOAT,
    kd FLOAT,
    t_lag INT,
    created_at TIMESTAMP DEFAULT NOW()
  );
  CREATE TABLE IF NOT EXISTS sensor_data (
    id SERIAL PRIMARY KEY,
    device_id TEXT,
    current_level FLOAT,
    target_level FLOAT,
    avg_friend_lag FLOAT,
    created_at TIMESTAMP DEFAULT NOW()
  );
`);

// POST /api/config — ESP32 sends once at startup
app.post('/api/config', async (req, res) => {
  try {
    const { device_id = "Tank_A", Kp, Ki, Kd, T_LAG } = req.body;
    await pool.query(
      `INSERT INTO config(device_id, kp, ki, kd, t_lag) 
       VALUES($1,$2,$3,$4,$5)`,
      [device_id, Kp, Ki, Kd, T_LAG]
    );
    res.json({ success: true, message: "Config saved" });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// POST /api/data — every 15s
app.post('/api/data', async (req, res) => {
  try {
    const { device_id = "Tank_A", current_level, target_level, avg_friend_lag } = req.body;
    await pool.query(
      `INSERT INTO sensor_data(device_id, current_level, target_level, avg_friend_lag) 
       VALUES($1,$2,$3,$4)`,
      [device_id, current_level, target_level, avg_friend_lag || null]
    );
    res.json({ success: true, message: "Data saved" });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// GET latest config
app.get('/api/config/latest', async (req, res) => {
  const result = await pool.query(
    `SELECT * FROM config ORDER BY id DESC LIMIT 1`
  );
  res.json(result.rows[0] || {});
});

// GET history (last N hours)
app.get('/api/data/history', async (req, res) => {
  let hours = parseInt(req.query.hours) || 1;
  if (hours > 48) hours = 48;
  const result = await pool.query(
    `SELECT current_level, target_level, avg_friend_lag, created_at 
     FROM sensor_data 
     WHERE created_at > NOW() - INTERVAL '${hours} hours'
     ORDER BY created_at ASC`
  );
  res.json(result.rows);
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`ESP32 IoT API running on port ${port}`);
});