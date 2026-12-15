const express = require('express');
const path = require('path');
const { Pool } = require('pg');

const app = express();
const PORT = process.env.PORT || 3000;

const CONNECTION_STRING =
  process.env.DATABASE_URL ||
  'postgresql://neondb_owner:npg_LiqWu3jh4apM@ep-empty-salad-aw0528c4-pooler.c-12.us-east-1.aws.neon.tech/neondb?sslmode=require';

const pool = new Pool({
  connectionString: CONNECTION_STRING,
  ssl: { rejectUnauthorized: false },
});

app.use(express.json());
app.use(express.static(path.join(__dirname)));

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ connected: true });
  } catch (err) {
    res.status(500).json({ connected: false, error: err.message });
  }
});

app.get('/api/state', async (req, res) => {
  try {
    const [banks, donors, donations, units, requests, allocations] = await Promise.all([
      pool.query('SELECT bank_id AS id, name, city FROM blood_banks ORDER BY bank_id'),
      pool.query(`
        SELECT donor_id AS id, full_name AS name, cnic, blood_group AS "group",
               phone, city, TO_CHAR(last_donation_date, 'YYYY-MM-DD') AS "lastDonation"
        FROM donors ORDER BY donor_id DESC
      `),
      pool.query(`
        SELECT donation_id AS id, donor_id AS "donorId", bank_id AS "bankId",
               volume_ml AS volume, TO_CHAR(donation_date, 'YYYY-MM-DD') AS date
        FROM donations ORDER BY donation_id
      `),
      pool.query(`
        SELECT unit_id AS id, donation_id AS "donationId", donor_id AS "donorId",
               blood_group AS "group", bank_id AS "bankId",
               TO_CHAR(collection_date, 'YYYY-MM-DD') AS collected,
               TO_CHAR(expiry_date, 'YYYY-MM-DD') AS expiry,
               (status = 'Used') AS used
        FROM blood_units ORDER BY unit_id
      `),
      pool.query(`
        SELECT request_id AS id, TO_CHAR(request_date, 'YYYY-MM-DD') AS date,
               patient_name AS patient, hospital, blood_group AS "group",
               units_required AS units, urgency, status,
               (SELECT COUNT(*)::int FROM emergency_allocations ea WHERE ea.request_id = er.request_id) AS issued
        FROM emergency_requests er ORDER BY request_id
      `),
      pool.query('SELECT request_id AS "reqId", unit_id AS "unitId" FROM emergency_allocations ORDER BY allocation_id'),
    ]);

    res.json({
      banks: banks.rows,
      donors: donors.rows,
      donations: donations.rows,
      units: units.rows,
      requests: requests.rows,
      allocations: allocations.rows,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/banks', async (req, res) => {
  const { name, city } = req.body;
  try {
    const { rows } = await pool.query(
      'INSERT INTO blood_banks (name, city) VALUES ($1, $2) RETURNING bank_id AS id, name, city',
      [name, city]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/donors', async (req, res) => {
  const { name, cnic, group, phone, city, lastDonation } = req.body;
  try {
    const { rows } = await pool.query(
      `INSERT INTO donors (full_name, cnic, blood_group, phone, city, last_donation_date)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING donor_id AS id, full_name AS name, cnic, blood_group AS "group",
                 phone, city, TO_CHAR(last_donation_date, 'YYYY-MM-DD') AS "lastDonation"`,
      [name, cnic, group, phone, city, lastDonation || null]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/donors/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM donors WHERE donor_id = $1', [req.params.id]);
    res.json({ deleted: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/donations', async (req, res) => {
  const { donorId, bankId, volume, date } = req.body;
  try {
    const { rows: donRows } = await pool.query(
      `INSERT INTO donations (donor_id, bank_id, donation_date, volume_ml)
       VALUES ($1, $2, $3, $4)
       RETURNING donation_id AS id`,
      [donorId, bankId, date, volume]
    );
    const { rows: unitRows } = await pool.query(
      `SELECT unit_id AS id, donation_id AS "donationId", donor_id AS "donorId",
              blood_group AS "group", bank_id AS "bankId",
              TO_CHAR(collection_date, 'YYYY-MM-DD') AS collected,
              TO_CHAR(expiry_date, 'YYYY-MM-DD') AS expiry,
              (status = 'Used') AS used
       FROM blood_units WHERE donation_id = $1`,
      [donRows[0].id]
    );
    res.status(201).json(unitRows[0]);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/units/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM blood_units WHERE unit_id = $1', [req.params.id]);
    res.json({ deleted: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/emergency', async (req, res) => {
  const { patient, hospital, group, units, urgency, compat } = req.body;
  const COMPAT = {
    'O-': ['O-'],
    'O+': ['O+', 'O-'],
    'A-': ['A-', 'O-'],
    'A+': ['A+', 'A-', 'O+', 'O-'],
    'B-': ['B-', 'O-'],
    'B+': ['B+', 'B-', 'O+', 'O-'],
    'AB-': ['AB-', 'A-', 'B-', 'O-'],
    'AB+': ['AB+', 'AB-', 'A+', 'A-', 'B+', 'B-', 'O+', 'O-'],
  };
  const allowed = compat ? (COMPAT[group] || [group]) : [group];

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: candidates } = await client.query(
      `SELECT unit_id, blood_group, TO_CHAR(collection_date, 'YYYY-MM-DD') AS collected
       FROM blood_units
       WHERE status = 'Available'
         AND expiry_date >= CURRENT_DATE
         AND blood_group = ANY($1::text[])
       ORDER BY (CASE WHEN blood_group = $2 THEN 0 ELSE 1 END),
                collection_date ASC,
                unit_id ASC`,
      [allowed, group]
    );

    const picked = candidates.slice(0, units);
    const status =
      picked.length === units ? 'Fulfilled' : picked.length > 0 ? 'Partial' : 'Unfulfilled';

    const { rows: reqRows } = await client.query(
      `INSERT INTO emergency_requests (patient_name, hospital, blood_group, units_required, urgency, status)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING request_id AS id`,
      [patient, hospital, group, units, urgency, status]
    );
    const reqId = reqRows[0].id;

    for (const u of picked) {
      await client.query(
        'INSERT INTO emergency_allocations (request_id, unit_id) VALUES ($1, $2)',
        [reqId, u.unit_id]
      );
      await client.query(
        "UPDATE blood_units SET status = 'Used' WHERE unit_id = $1",
        [u.unit_id]
      );
    }

    await client.query('COMMIT');
    res.json({
      st: status,
      picked: picked.map((u) => ({ id: u.unit_id, group: u.blood_group, collected: u.collected })),
    });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});