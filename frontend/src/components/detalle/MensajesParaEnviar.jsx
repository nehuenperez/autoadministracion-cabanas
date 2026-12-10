import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { listarMensajes } from '../../services/mensajes.service.js';
import { useDatos } from '../../hooks/useDatos.js';
import { armarLinkWhatsapp, completarMensaje, mensajeDeBienvenida } from '../../utils/whatsapp.js';

function Opcion({ telefono, titulo, texto, onElegir }) {
  return (
    <li>
      <a
        href={armarLinkWhatsapp(telefono, texto)}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onElegir}
        className="flex items-center gap-3 py-3 min-h-11"
      >
        <div className="flex-1 min-w-0">
          <p className="text-[15px] font-semibold text-slate-900">{titulo}</p>
          {texto && <p className="text-sm text-slate-500 truncate">{texto.split('\n')[0]}</p>}
        </div>
        <ChevronRight className="size-5 text-slate-400 shrink-0" aria-hidden="true" />
      </a>
    </li>
  );
}

/**
 * Qué mensaje mandar por WhatsApp: el de bienvenida, uno de los guardados en
 * Mensajes (con los marcadores ya completados) o ninguno. Cada opción abre el
 * chat del titular con el texto escrito, listo para revisar y enviar.
 * Los guardados se piden recién cuando se abre esta lista.
 */
export default function MensajesParaEnviar({ telefono, datos, onElegir }) {
  const { datos: guardados, cargando, error } = useDatos(listarMensajes);

  return (
    <div className="border border-slate-200 rounded-xl px-3 animate-aparecer">
      <ul className="divide-y divide-slate-100">
        <Opcion telefono={telefono} titulo="Bienvenida" texto={mensajeDeBienvenida(datos)} onElegir={onElegir} />
        {(guardados ?? []).map((m) => (
          <Opcion
            key={m.id}
            telefono={telefono}
            titulo={m.titulo}
            texto={completarMensaje(m.texto, datos)}
            onElegir={onElegir}
          />
        ))}
        {cargando && <li className="py-3 text-sm text-slate-500">Cargando mensajes guardados…</li>}
        {error && !guardados && (
          <li className="py-3 text-sm text-rose-700">No se pudieron cargar los mensajes guardados.</li>
        )}
        <Opcion telefono={telefono} titulo="Solo abrir el chat" texto="" onElegir={onElegir} />
      </ul>
      <Link to="/mensajes" className="block py-3 text-sm font-medium text-blue-700 border-t border-slate-100">
        Cargar o editar mensajes
      </Link>
    </div>
  );
}
