const pool = require('./db');
const mp = require('./mercadopago');
const { devolver } = require('./estoque');
let executando = false;

async function expirarPedido(id) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[p]] = await conn.query("SELECT * FROM pedidos WHERE id = ? AND status = 'novo' AND expira_em <= NOW() FOR UPDATE", [id]);
    if (p) {
      await devolver(conn, p);
      await conn.query("UPDATE pedidos SET status = 'cancelado' WHERE id = ?", [p.id]);
    }
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
}

async function verificar() {
  if (executando) return;
  executando = true;
  try {
    await pool.query('DELETE FROM tokens_conta WHERE expira_em < NOW()');
    await pool.query('DELETE FROM codigos_conta WHERE expira_em < NOW()');
    const [pedidos] = await pool.query(`SELECT p.*, l.mp_access_token FROM pedidos p JOIN lojas l ON l.id = p.loja_id
      WHERE p.status = 'novo' AND p.expira_em <= NOW()
      AND (p.rever_reserva_em IS NULL OR p.rever_reserva_em <= NOW())
      ORDER BY COALESCE(p.rever_reserva_em, p.expira_em), p.id LIMIT 50`);
    for (const p of pedidos) {
      try {
        if (p.mp_access_token) {
          const pag = await mp.consultar(mp.tokenDaLoja(p), p.codigo);
          const status = await mp.aplicar(p, pag);
          if (status !== 'novo') continue;
          if (pag && ['approved', 'in_process', 'in_mediation', 'authorized'].includes(pag.status)) {
            await adiarConsulta(p.id);
            continue;
          }
        }
        await expirarPedido(p.id);
      } catch (e) {
        // Sem consultar o gateway, não é seguro presumir que o pagamento não aconteceu.
        console.error('[reservas] Não foi possível conferir o pedido', p.codigo, e.code || e.message);
        await adiarConsulta(p.id);
      }
    }
  } finally { executando = false; }
}

function adiarConsulta(id) {
  return pool.execute("UPDATE pedidos SET rever_reserva_em=DATE_ADD(NOW(), INTERVAL 5 MINUTE) WHERE id=? AND status='novo'", [id]);
}

function iniciar() {
  const rodar = () => verificar().catch(e => console.error('[reservas]', e.code || e.message));
  rodar();
  const timer = setInterval(rodar, 60000);
  timer.unref();
  return () => clearInterval(timer);
}
module.exports = { iniciar, verificar, expirarPedido };
