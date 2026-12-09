// Abre el cajón monedero a través del servicio del PC de caja (caja-pc/cajon.ps1).
// Devuelve false si no responde (otro equipo, o el servicio apagado): cobrar nunca debe fallar por el cajón.
export async function abrirCajon() {
  try {
    const r = await fetch('http://localhost:9555/abrir', { method: 'POST', signal: AbortSignal.timeout(3000) });
    return r.ok;
  } catch {
    return false;
  }
}
