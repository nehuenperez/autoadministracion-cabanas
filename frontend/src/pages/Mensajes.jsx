import { useRef, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { listarMensajes, crearMensaje, editarMensaje, eliminarMensaje } from '../services/mensajes.service.js';
import { useDatos } from '../hooks/useDatos.js';
import { MARCADORES } from '../utils/whatsapp.js';
import { claseDeCampo } from '../utils/estilos.js';
import Pantalla from '../components/layout/Pantalla.jsx';
import Encabezado from '../components/layout/Encabezado.jsx';
import Tarjeta from '../components/comunes/Tarjeta.jsx';
import Campo from '../components/comunes/Campo.jsx';
import Boton from '../components/comunes/Boton.jsx';
import Aviso from '../components/comunes/Aviso.jsx';
import Cargando from '../components/comunes/Cargando.jsx';
import MensajeFlotante from '../components/comunes/MensajeFlotante.jsx';

/** Alta o edición de un mensaje. */
function FormularioMensaje({ mensaje, ocupado, onGuardar, onCancelar }) {
  const [form, setForm] = useState({ titulo: mensaje?.titulo ?? '', texto: mensaje?.texto ?? '' });
  const completo = form.titulo.trim() && form.texto.trim();

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (completo) onGuardar(form);
      }}
    >
      <Campo rotulo="Título" ayuda="Para encontrarlo rápido, por ejemplo «Cancelación» o «Reglas de ingreso».">
        <input
          value={form.titulo}
          onChange={(e) => setForm({ ...form, titulo: e.target.value })}
          maxLength={100}
          className={claseDeCampo}
          autoFocus
        />
      </Campo>
      <Campo rotulo="Mensaje">
        <textarea
          value={form.texto}
          onChange={(e) => setForm({ ...form, texto: e.target.value })}
          maxLength={4000}
          rows={10}
          className={`${claseDeCampo} py-3 leading-relaxed`}
          placeholder="Pegá acá el mensaje que tenés en las notas del celular"
        />
      </Campo>
      <div className="text-sm text-slate-600 bg-slate-50 rounded-xl p-3 space-y-1">
        <p className="font-medium text-slate-700">Se completan solos al mandarlo:</p>
        <ul className="space-y-0.5">
          {MARCADORES.map(({ marca, descripcion }) => (
            <li key={marca}>
              <code className="font-semibold text-slate-900">{marca}</code> {descripcion}
            </li>
          ))}
        </ul>
      </div>
      <div className="flex gap-2">
        <Boton type="submit" ancho disabled={ocupado || !completo}>Guardar mensaje</Boton>
        <Boton variante="secundario" onClick={onCancelar}>Cancelar</Boton>
      </div>
    </form>
  );
}

/**
 * Los mensajes guardados para WhatsApp (cancelación, reglas de ingreso...).
 * Se mandan desde el botón de WhatsApp de cada reserva.
 */
export default function Mensajes() {
  const { datos: mensajes, cargando, error, recargar } = useDatos(listarMensajes);
  // null = sin formulario abierto; 'nuevo' o el id del mensaje que se edita
  const [editando, setEditando] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const enCurso = useRef(false);

  async function ejecutar(accion, textoExito) {
    if (enCurso.current) return;
    enCurso.current = true;
    setOcupado(true);
    try {
      await accion();
      await recargar();
      setEditando(null);
      setAviso({ texto: textoExito, tipo: 'exito' });
    } catch (err) {
      setAviso({ texto: err.response?.data?.error || 'No se pudo guardar. Revisá la conexión.', tipo: 'error' });
    } finally {
      enCurso.current = false;
      setOcupado(false);
    }
  }

  function borrar(mensaje) {
    if (!confirm(`¿Borrar el mensaje «${mensaje.titulo}»?`)) return;
    ejecutar(() => eliminarMensaje(mensaje.id), 'Mensaje borrado');
  }

  return (
    <Pantalla
      conNavegacion
      encabezado={<Encabezado titulo="Mensajes" subtitulo="Para mandar por WhatsApp desde cada reserva" />}
    >
      {cargando ? (
        <Cargando texto="Cargando mensajes…" pantallaCompleta={false} />
      ) : error && !mensajes ? (
        <Aviso>No se pudieron cargar los mensajes. Revisá la conexión y probá de nuevo.</Aviso>
      ) : (
        <>
          {editando === 'nuevo' ? (
            <Tarjeta titulo="Nuevo mensaje">
              <FormularioMensaje
                ocupado={ocupado}
                onGuardar={(form) => ejecutar(() => crearMensaje(form), 'Mensaje guardado')}
                onCancelar={() => setEditando(null)}
              />
            </Tarjeta>
          ) : (
            <Boton ancho icono={Plus} onClick={() => setEditando('nuevo')}>Nuevo mensaje</Boton>
          )}

          {mensajes.length === 0 && editando !== 'nuevo' && (
            <Aviso tipo="info">
              Todavía no hay mensajes guardados. Cargá los que tenés en las notas del celular
              (cancelación, reglas de ingreso…) y después los mandás desde el botón de WhatsApp
              de cada reserva.
            </Aviso>
          )}

          {mensajes.map((mensaje) =>
            editando === mensaje.id ? (
              <Tarjeta key={mensaje.id} titulo="Editar mensaje">
                <FormularioMensaje
                  mensaje={mensaje}
                  ocupado={ocupado}
                  onGuardar={(form) => ejecutar(() => editarMensaje(mensaje.id, form), 'Mensaje actualizado')}
                  onCancelar={() => setEditando(null)}
                />
              </Tarjeta>
            ) : (
              <Tarjeta key={mensaje.id} titulo={mensaje.titulo}>
                <p className="text-[15px] text-slate-700 whitespace-pre-line line-clamp-6">{mensaje.texto}</p>
                <div className="flex gap-2">
                  <Boton variante="secundario" tamano="chico" icono={Pencil} onClick={() => setEditando(mensaje.id)}>
                    Editar
                  </Boton>
                  <Boton variante="peligro" tamano="chico" icono={Trash2} onClick={() => borrar(mensaje)} disabled={ocupado}>
                    Borrar
                  </Boton>
                </div>
              </Tarjeta>
            )
          )}
        </>
      )}

      <MensajeFlotante mensaje={aviso} onCerrar={setAviso} />
    </Pantalla>
  );
}
