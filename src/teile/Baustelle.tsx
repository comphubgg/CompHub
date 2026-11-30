import { Link } from 'react-router-dom';

/*
 * Unbekannte Adresse innerhalb eines Bereichs: dichte Flaeche mit dem Weg zurueck (frueher ein deutscher "Wird gebaut"-Kreisel). Design 3.0:
 * Akzent des Bereichs (akz) statt fest Himmelblau, Bebas-Titel - so sieht die 404 in Competitive, Community und Streamer gleich aus.
 */
export default function Baustelle({ text = 'This page does not exist.', zurueck = '/competitive', ziel = 'Competitive overview' }: { text?: string; zurueck?: string; ziel?: string }) {
  return (
    <div className="grid min-h-[50vh] place-items-center">
      <div className="fl w-full max-w-md p-8 text-center">
        <p className="ueber">404</p>
        <h1 className="titel mt-2 text-5xl">Page not found</h1>
        <p className="mt-2 text-sm text-white/55">{text}</p>
        <Link to={zurueck} className="knopf-prim mt-6">Back to the {ziel}</Link>
      </div>
    </div>
  );
}
