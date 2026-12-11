import logo from './assets/gestiqlub.png';
import { version } from '../package.json';

// Firma del software: el bar es la marca principal, GestiQlub va discreto al pie
export default function Firma() {
  return (
    <footer className="firma">
      <img src={logo} alt="GestiQlub" />
      <div>Versión {version.replace(/\.0$/, '')}</div>
      <div>© {new Date().getFullYear()} OCPX Technologies · Todos los derechos reservados</div>
    </footer>
  );
}
