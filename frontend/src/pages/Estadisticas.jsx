import { useCallback, useState } from 'react';
import { ESTADOS } from '../utils/estados.js';
import { useNavigate } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { obtenerEstadisticas } from '../services/estadisticas.service.js';
import { useDatos } from '../hooks/useDatos.js';
import { NOMBRES_MESES, formatearFecha, formatearRango } from '../utils/fechas.js';
import { formatearMonto } from '../utils/montos.js';
import Pantalla from '../components/layout/Pantalla.jsx';
import Encabezado from '../components/layout/Encabezado.jsx';
import SelectorDeMes from '../components/comunes/SelectorDeMes.jsx';
import Tarjeta from '../components/comunes/Tarjeta.jsx';
import Aviso from '../components/comunes/Aviso.jsx';
import Cargando from '../components/comunes/Cargando.jsx';

// El nombre que ve la usuaria para cada estado de la base
const VISTA_DE_ESTADOS = {
  [ESTADOS.SENADA]: { texto: 'Señadas', barra: 'bg-sky-500' },
  [ESTADOS.PAGADA]: { texto: 'Pagadas', barra: 'bg-emerald-500' },
  [ESTADOS.FINALIZADA]: { texto: 'Finalizadas', barra: 'bg-slate-400' },
  [ESTADOS.CANCELADA]: { texto: 'Canceladas', barra: 'bg-orange-400' },
};

function Barra({ porcentaje, color = 'bg-slate-900' }) {
  return (
    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden" aria-hidden="true">
      <div className={`${color} h-full rounded-full transition-all duration-500`} style={{ width: `${porcentaje}%` }} />
    </div>
  );
}

function Cifra({ rotulo, valor, detalle, className = '' }) {
  return (
    <div className={`bg-white rounded-2xl border border-slate-200 p-4 space-y-1 ${className}`}>
      <p className="text-sm text-slate-500">{rotulo}</p>
      <p className="text-2xl font-bold text-slate-900 tabular-nums">{valor}</p>
      {detalle && <p className="text-sm text-slate-500">{detalle}</p>}
    </div>
  );
}

/** Un monto chico con su rótulo, para las cuentas de cada cabaña. */
function Monto({ rotulo, valor, color = 'text-slate-900' }) {
  return (
    <div className="bg-slate-50 rounded-xl px-3 py-2 min-w-0">
      <p className="text-xs text-slate-500">{rotulo}</p>
      <p className={`text-[15px] font-semibold tabular-nums truncate ${color}`}>{formatearMonto(valor)}</p>
    </div>
  );
}

const porcentajeCobrado = (cobrado, facturado) => (facturado > 0 ? Math.min(100, (cobrado / facturado) * 100) : 0);

/**
 * Una reserva del mes: lo que factura en el mes, lo cobrado (cada cobro con el
 * día en que se recibió y su monto completo) y lo que falta. Si la estadía
 * cruza de mes, dice cuántas de sus noches caen en este y cuál es el total.
 * Tocándola se abre la reserva.
 */
function ReservaDelMes({ reserva }) {
  const navigate = useNavigate();
  const {
    id, titular, fechaCheckIn, fechaCheckOut, estado, facturado, cobrado, pendiente, cobros,
    nochesEnElMes, nochesTotales, totalReserva,
  } = reserva;
  const repartida = nochesEnElMes < nochesTotales;

  return (
    <li>
      <button
        type="button"
        onClick={() => navigate(`/reservas/${id}`)}
        className="w-full text-left py-3 flex items-start gap-2 min-h-11"
      >
        <div className="flex-1 min-w-0 space-y-1 text-sm">
          <div className="flex justify-between items-baseline gap-3">
            <p className="font-semibold text-slate-900 truncate capitalize">{titular ?? 'Sin titular'}</p>
            <p className="font-semibold text-slate-900 tabular-nums shrink-0">{formatearMonto(facturado)}</p>
          </div>
          <p className="text-slate-500">
            {formatearRango(fechaCheckIn, fechaCheckOut)}
            {estado === ESTADOS.CANCELADA && <span className="text-orange-700"> · Cancelada, se factura lo cobrado</span>}
          </p>
          {repartida && (
            <p className="text-blue-800 bg-blue-50 rounded-lg px-2 py-1">
              {nochesEnElMes} de {nochesTotales} noches en este mes · total de la reserva {formatearMonto(totalReserva)}
            </p>
          )}
          {cobros.length > 0 && (
            <ul className="space-y-0.5">
              {cobros.map((cobro) => (
                <li key={cobro.id} className="flex justify-between gap-3 text-slate-600">
                  <span>Recibido el {formatearFecha(cobro.fecha)} · {cobro.metodoPago}</span>
                  <span className="tabular-nums shrink-0">{formatearMonto(cobro.monto)}</span>
                </li>
              ))}
            </ul>
          )}
          {repartida && cobrado > 0 && (
            <p className="flex justify-between gap-3 text-slate-600">
              <span>De lo cobrado, parte de este mes</span>
              <span className="tabular-nums shrink-0">{formatearMonto(cobrado)}</span>
            </p>
          )}
          {pendiente > 0 && (
            <p className="flex justify-between gap-3 text-amber-700">
              <span>{repartida ? 'Falta cobrar, parte de este mes' : 'Falta cobrar'}</span>
              <span className="tabular-nums shrink-0">{formatearMonto(pendiente)}</span>
            </p>
          )}
        </div>
        <ChevronRight className="size-4 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
      </button>
    </li>
  );
}

function Informe({ datos }) {
  const {
    facturadoDelMes, cobradoDelMes, pendienteDelMes,
    porCabana, reservasDelMes, totalReservas, reservasPorEstado,
  } = datos;
  const cabanas = Object.keys(porCabana);
  const maxEstado = Math.max(1, ...Object.values(reservasPorEstado));

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Cifra
          className="col-span-2"
          rotulo="Facturado del mes"
          valor={formatearMonto(facturadoDelMes)}
          detalle={`${totalReservas} ${totalReservas === 1 ? 'reserva' : 'reservas'} con noches en este mes`}
        />
        <Cifra rotulo="Ya cobrado" valor={formatearMonto(cobradoDelMes)} />
        <Cifra rotulo="Falta cobrar" valor={formatearMonto(pendienteDelMes)} />
      </div>

      <Tarjeta titulo="Por cabaña">
        {cabanas.length === 0 ? (
          <p className="text-[15px] text-slate-500">Sin reservas en este mes.</p>
        ) : (
          <>
            <ul className="space-y-5">
              {cabanas.map((nombre) => {
                const { reservas, facturado, cobrado, pendiente } = porCabana[nombre];
                const suyas = reservasDelMes.filter((r) => r.cabana === nombre);
                return (
                  <li key={nombre} className="space-y-2">
                    <div className="flex justify-between items-baseline gap-3">
                      <span className="text-[15px] font-semibold text-slate-900 capitalize">{nombre}</span>
                      <span className="text-sm text-slate-500">
                        {reservas} {reservas === 1 ? 'reserva' : 'reservas'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <Monto rotulo="Facturado" valor={facturado} color="text-emerald-700" />
                      <Monto rotulo="Cobrado" valor={cobrado} />
                      <Monto rotulo="Falta" valor={pendiente} color={pendiente > 0 ? 'text-amber-700' : 'text-slate-900'} />
                    </div>
                    <Barra porcentaje={porcentajeCobrado(cobrado, facturado)} color="bg-emerald-500" />
                    {suyas.length > 0 && (
                      <details>
                        <summary className="text-sm text-blue-700 cursor-pointer select-none py-1">
                          Ver {suyas.length === 1 ? 'la reserva' : `las ${suyas.length} reservas`} y sus cobros
                        </summary>
                        <ul className="divide-y divide-slate-100">
                          {suyas.map((reserva) => (
                            <ReservaDelMes key={reserva.id} reserva={reserva} />
                          ))}
                        </ul>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
            <dl className="border-t border-slate-200 pt-3 space-y-1 text-[15px]">
              <div className="flex justify-between items-baseline gap-3">
                <dt className="font-semibold text-slate-900">Total facturado</dt>
                <dd className="font-bold text-emerald-700 tabular-nums">{formatearMonto(facturadoDelMes)}</dd>
              </div>
              <div className="flex justify-between items-baseline gap-3">
                <dt className="text-slate-600">Ya cobrado</dt>
                <dd className="font-medium text-slate-900 tabular-nums">{formatearMonto(cobradoDelMes)}</dd>
              </div>
              <div className="flex justify-between items-baseline gap-3">
                <dt className="text-slate-600">Falta cobrar</dt>
                <dd className="font-medium text-slate-900 tabular-nums">{formatearMonto(pendienteDelMes)}</dd>
              </div>
            </dl>
            <p className="text-sm text-slate-500">
              Cada reserva suma en el mes de su estadía. Si la estadía cruza de mes, el total se
              reparte según las noches que caen en cada uno. Lo que se cobró antes, como una seña,
              queda anotado con el día en que se recibió, pero suma en los meses de la estadía.
            </p>
          </>
        )}
      </Tarjeta>

      <Tarjeta titulo="Estado de las reservas del mes">
        <ul className="space-y-3">
          {Object.entries(reservasPorEstado).map(([estado, cantidad]) => (
            <li key={estado} className="space-y-1.5">
              <div className="flex justify-between items-baseline text-[15px]">
                <span className="text-slate-700">{VISTA_DE_ESTADOS[estado]?.texto ?? estado}</span>
                <span className="font-semibold text-slate-900 tabular-nums">{cantidad}</span>
              </div>
              <Barra porcentaje={(cantidad / maxEstado) * 100} color={VISTA_DE_ESTADOS[estado]?.barra} />
            </li>
          ))}
        </ul>
      </Tarjeta>
    </>
  );
}

export default function Estadisticas() {
  const [periodo, setPeriodo] = useState(() => ({ mes: new Date().getMonth() + 1, anio: new Date().getFullYear() }));
  const cargar = useCallback(() => obtenerEstadisticas(periodo.mes, periodo.anio), [periodo]);
  const { datos, cargando, error } = useDatos(cargar);

  function cambiarMes(salto) {
    const fecha = new Date(periodo.anio, periodo.mes - 1 + salto, 1);
    setPeriodo({ mes: fecha.getMonth() + 1, anio: fecha.getFullYear() });
  }

  return (
    <Pantalla conNavegacion encabezado={<Encabezado titulo="Informes" subtitulo="Facturación y reservas de cada mes" />}>
      <div className="bg-white rounded-2xl border border-slate-200 px-2 py-1">
        <SelectorDeMes titulo={`${NOMBRES_MESES[periodo.mes - 1]} ${periodo.anio}`} onCambiar={cambiarMes} />
      </div>

      {cargando ? (
        <Cargando texto="Calculando…" pantallaCompleta={false} />
      ) : error ? (
        <Aviso>No se pudo cargar el informe de este mes. Revisá la conexión y probá de nuevo.</Aviso>
      ) : (
        <Informe datos={datos} />
      )}
    </Pantalla>
  );
}
