import { DataTypes } from 'sequelize';

/**
 * La seña pasa a ser un monto libre: se quita el porcentaje. El monto de la
 * seña de cada reserva (montoSena) queda como estaba. Si la columna ya no
 * está, no hace nada.
 */
async function up({ context: queryInterface }) {
  const columnas = await queryInterface.describeTable('reservas');
  if (!columnas.porcentajeSena) return;

  await queryInterface.removeColumn('reservas', 'porcentajeSena');
}

async function down({ context: queryInterface }) {
  const columnas = await queryInterface.describeTable('reservas');
  if (columnas.porcentajeSena) return;

  await queryInterface.addColumn('reservas', 'porcentajeSena', {
    type: DataTypes.DECIMAL(5, 2),
    allowNull: false,
    defaultValue: 0,
  });
}

export { up, down };
