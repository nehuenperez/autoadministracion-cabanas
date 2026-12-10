import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { armarLinkWhatsapp, numeroParaWhatsapp, mensajeDeBienvenida, completarMensaje } from './whatsapp.js';

describe('numeroParaWhatsapp', () => {
  const casos = [
    ['característica y número', '266 4555666', '5492664555666'],
    ['todo pegado', '2664555666', '5492664555666'],
    ['con el 0 de larga distancia', '0266 4555666', '5492664555666'],
    ['con 0 y 15 separados', '0351 15 6123456', '5493516123456'],
    ['con 15 separado y sin 0', '11 15 5555 4444', '5491155554444'],
    ['con 0 y 15 pegados', '0266154555666', '5492664555666'],
    ['con 15 pegado en característica de 4 cifras', '265215123456', '5492652123456'],
    ['con guiones y paréntesis', '(0266) 455-5666', '5492664555666'],
    ['ya en formato internacional', '+54 9 266 455-5666', '5492664555666'],
    ['internacional sin el 9', '+54 266 4555666', '5492664555666'],
    ['internacional con 00', '0054 9 266 4555666', '5492664555666'],
    ['número extranjero', '+598 99 123 456', '59899123456'],
  ];

  for (const [descripcion, entrada, esperado] of casos) {
    it(descripcion, () => {
      assert.equal(numeroParaWhatsapp(entrada), esperado);
    });
  }

  it('deja tal cual un número sin característica, que no se puede completar', () => {
    assert.equal(numeroParaWhatsapp('4555666'), '4555666');
  });
});

describe('armarLinkWhatsapp', () => {
  it('arma el link con el número internacional y el mensaje codificado', () => {
    assert.equal(armarLinkWhatsapp('266 4555666', 'Hola Norma 😊'), 'https://wa.me/5492664555666?text=Hola%20Norma%20%F0%9F%98%8A');
  });
});

describe('mensajeDeBienvenida', () => {
  it('saluda al titular, nombra la cabaña y el saldo', () => {
    const mensaje = mensajeDeBienvenida({ nombre: 'javier', cabana: 'Estudio', saldo: 300000 });
    assert.equal(mensaje, [
      'Hola Javier 😊',
      '¡Los esperamos pronto en Aroma del Potrero 🌿!',
      'Les recordamos algunos detalles previos a su llegada: reserva por cabaña Estudio',
      '💰 Saldo pendiente a abonar: $300.000',
      '🕒 Check-in: a partir de las 14:00 hs',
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
      'Natalia',
      'Aroma del Potrero – Potrero de los Funes',
    ].join('\n'));
  });

  it('un nombre compuesto sale con mayúscula en cada palabra', () => {
    const mensaje = mensajeDeBienvenida({ nombre: 'MARÍA josé', cabana: 'Estudio', saldo: 1 });
    assert.ok(mensaje.startsWith('Hola María José 😊\n'));
  });

  it('sin saldo pendiente no menciona el saldo', () => {
    const mensaje = mensajeDeBienvenida({ nombre: 'Javier', cabana: 'Estudio', saldo: 0 });
    assert.ok(mensaje.startsWith('Hola Javier 😊\n'));
    assert.ok(!mensaje.includes('Saldo pendiente'));
  });
});

describe('completarMensaje', () => {
  const datos = { nombre: 'javier', cabana: 'Estudio familiar', saldo: 150000, fechaCheckIn: '2027-01-23', fechaCheckOut: '2027-01-25' };

  it('reemplaza los marcadores con los datos de la reserva', () => {
    assert.equal(
      completarMensaje('Hola {nombre}: cabaña {cabaña}, del {entrada} al {salida}. Saldo {saldo}.', datos),
      'Hola Javier: cabaña Estudio familiar, del 23/01/2027 al 25/01/2027. Saldo $150.000.'
    );
  });

  it('acepta los marcadores sin tilde y en mayúsculas', () => {
    assert.equal(completarMensaje('{Cabana} / {CABAÑA} / {Nombre}', datos), 'Estudio familiar / Estudio familiar / Javier');
  });

  it('deja como están los marcadores desconocidos o sin dato', () => {
    assert.equal(completarMensaje('{patente} {nombre}', { cabana: 'Estudio' }), '{patente} {nombre}');
  });

  it('un saldo en cero se muestra como $0', () => {
    assert.equal(completarMensaje('Saldo: {saldo}', { saldo: 0 }), 'Saldo: $0');
  });
});
