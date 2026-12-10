import { formatearMonto } from './montos.js';
import { formatearFecha } from './fechas.js';
import { NEGOCIO } from '../config/negocio.js';

/**
 * wa.me necesita el número en formato internacional, sin "+" ni espacios:
 * para un celular argentino es 54 + 9 + característica + número, sin el 0
 * de larga distancia ni el 15. Como los teléfonos se guardan tal como los
 * escribió el huésped ("266 4555666", "0351 15 6123456"), hay que convertirlos:
 * con el número local tal cual, WhatsApp lo lee como internacional y "266..."
 * termina siendo un número de Lesoto (+266).
 */
function numeroParaWhatsapp(telefono) {
  const texto = String(telefono ?? '').trim();
  let digitos = texto.replace(/\D/g, '');

  // Prefijo internacional escrito como 00 en vez de +
  const esInternacional = texto.startsWith('+') || digitos.startsWith('00');
  digitos = digitos.replace(/^00/, '');

  if (digitos.startsWith('54')) {
    const resto = digitos.slice(2).replace(/^9/, '');
    return resto.length === 10 ? `549${resto}` : digitos;
  }

  // Con "+" y otro código de país es un número extranjero: va tal cual
  if (esInternacional) return digitos;

  // El 15 sólo se puede sacar con seguridad si vino separado ("0351 15 6123456")
  const grupos = texto.split(/[^\d]+/).filter(Boolean);
  if (grupos.length > 1 && grupos.slice(1).includes('15')) {
    const indice = grupos.indexOf('15', 1);
    digitos = [...grupos.slice(0, indice), ...grupos.slice(indice + 1)].join('');
  }

  digitos = digitos.replace(/^0/, '');

  // Pegado ("2664154555666"): característica de 2 a 4 cifras + 15 + número
  if (digitos.length === 12) {
    const caracteristica = [2, 3, 4].find((largo) => digitos.slice(largo, largo + 2) === '15');
    if (caracteristica) digitos = digitos.slice(0, caracteristica) + digitos.slice(caracteristica + 2);
  }

  // Sin la característica no se puede armar el número completo: queda como está
  return digitos.length === 10 ? `549${digitos}` : digitos;
}

function armarLinkWhatsapp(telefono, mensaje) {
  return `https://wa.me/${numeroParaWhatsapp(telefono)}?text=${encodeURIComponent(mensaje)}`;
}

/** "javier" → "Javier", "MARÍA josé" → "María José" */
const conMayuscula = (texto) =>
  String(texto ?? '').trim().toLocaleLowerCase('es-AR').replace(/(^|\s)\p{L}/gu, (letra) => letra.toLocaleUpperCase('es-AR'));

/**
 * El mensaje previo a la llegada, dirigido al titular (`nombre`). Si no queda
 * saldo, se omite ese renglón.
 */
function mensajeDeBienvenida({ nombre, cabana, saldo = 0 }) {
  const saludo = conMayuscula(nombre);
  return [
    `Hola${saludo ? ` ${saludo}` : ''} 😊`,
    `¡Los esperamos pronto en ${NEGOCIO.nombre} 🌿!`,
    `Les recordamos algunos detalles previos a su llegada${cabana ? `: reserva por cabaña ${cabana}` : ':'}`,
    saldo > 0 ? `💰 Saldo pendiente a abonar: ${formatearMonto(saldo)}` : null,
    `🕒 Check-in: a partir de las ${NEGOCIO.horaCheckIn} hs`,
    '⏰ Les pedimos que nos informen en el día de mañana si tienen un horario estimado de llegada para coordinar el ingreso.',
    '🏊 Uso de pileta:',
    'Recuerden traer sus toallones para el uso de la mini piscina climatizada.',
    'Disponemos de alquiler con costo de batas para adultos.',
    '',
    'Recuerden enviarme los datos solicitados anteriormente en la confirmación, son necesarios para el check in.',
    '',
    'Envío ubicación en el próximo mensaje.',
    '',
    'Ante cualquier consulta, quedamos a disposición.',
    '¡Buen viaje y los esperamos! ✨',
    NEGOCIO.firma,
    `${NEGOCIO.nombre} – ${NEGOCIO.localidad}`,
  ]
    .filter((renglon) => renglon !== null)
    .join('\n');
}

/**
 * Los marcadores que se pueden escribir en un mensaje guardado. Al mandarlo se
 * reemplazan por los datos de la reserva. Se aceptan con o sin tilde y en
 * mayúsculas o minúsculas: {cabaña}, {cabana}, {Cabaña}.
 */
const MARCADORES = [
  { marca: '{nombre}', descripcion: 'nombre del titular', valor: (d) => conMayuscula(d.nombre) },
  { marca: '{cabaña}', descripcion: 'cabaña de la reserva', valor: (d) => d.cabana },
  { marca: '{entrada}', descripcion: 'fecha de check-in', valor: (d) => d.fechaCheckIn && formatearFecha(d.fechaCheckIn) },
  { marca: '{salida}', descripcion: 'fecha de check-out', valor: (d) => d.fechaCheckOut && formatearFecha(d.fechaCheckOut) },
  { marca: '{saldo}', descripcion: 'saldo pendiente', valor: (d) => formatearMonto(d.saldo ?? 0) },
];

/** '{Cabaña}' → 'cabana', para comparar sin tildes ni mayúsculas */
const normalizar = (texto) => texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

const VALOR_DE_MARCADOR = new Map(MARCADORES.map((m) => [normalizar(m.marca.slice(1, -1)), m.valor]));

/**
 * Completa los marcadores de un mensaje guardado con los datos de la reserva.
 * Un marcador desconocido, o uno sin dato (una reserva sin titular), queda
 * como está, para que se note antes de mandarlo.
 */
function completarMensaje(texto, datos = {}) {
  return String(texto ?? '').replace(/\{([^{}\n]+)\}/g, (marca, nombre) => {
    const valor = VALOR_DE_MARCADOR.get(normalizar(nombre))?.(datos);
    return valor ? String(valor) : marca;
  });
}

export { armarLinkWhatsapp, numeroParaWhatsapp, mensajeDeBienvenida, completarMensaje, MARCADORES };
