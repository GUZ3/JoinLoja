// Conexão com o MySQL. "pool" = várias conexões reaproveitadas (mais rápido que abrir uma por pedido).
const mysql = require('mysql2/promise');
const { db } = require('./config/env');

const pool = mysql.createPool({
  ...db,
  waitForConnections: true,
  connectionLimit: 10,
  decimalNumbers: true, // DECIMAL volta como número (e não texto) no JavaScript
  charset: 'utf8mb4',
});

module.exports = pool;
