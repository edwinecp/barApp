import { createHash, createHmac } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { query } from './db.js';
import { httpError } from './errores.js';

// 111111, 123456, 987654, 121212, 123123…: lo primero que alguien probaría
export function pinFacil(pin) {
  const pasos = [...pin].slice(1).map((d, i) => (Number(d) - Number(pin[i]) + 10) % 10);
  const seguidos = pasos.every((p) => p === pasos[0] && [0, 1, 9].includes(p));
  return seguidos || pin === pin.slice(0, 2).repeat(3) || pin === pin.slice(0, 3).repeat(2);
}

// Valida un PIN nuevo y lo devuelve cifrado. El login busca entre los usuarios activos, así que no puede repetirse.
export async function cifrarPin(pin, exceptoId = null) {
  const texto = String(pin ?? '');
  if (!/^\d{6}$/.test(texto)) throw httpError(400, 'El PIN debe tener 6 dígitos');
  if (pinFacil(texto)) throw httpError(400, 'Ese PIN es muy fácil de adivinar: elige otro');
  const { rows } = await query("SELECT pin_hash FROM usuarios WHERE activo AND rol <> 'personal' AND id IS DISTINCT FROM $1", [exceptoId]);
  for (const u of rows) {
    if (await bcrypt.compare(texto, u.pin_hash)) throw httpError(400, 'Ese PIN ya lo usa otro usuario');
  }
  return bcrypt.hash(texto, 10);
}

// Huella del PIN para encontrar al usuario en el login con una sola comparación lenta (bcrypt).
// Empieza con una marca de la clave: si cambian JWT_SECRET, las huellas viejas se reconocen y se rehacen al entrar.
export const marcaClave = () => createHash('sha256').update(String(process.env.JWT_SECRET)).digest('hex').slice(0, 8);
export const huellaPin = (pin) => `${marcaClave()}:${createHmac('sha256', String(process.env.JWT_SECRET)).update(`pin:${pin}`).digest('hex')}`;
