import { DataTypes } from 'sequelize';

/**
 * Tabla de mensajes guardados para WhatsApp. Se crea sólo si no existe, así que
 * volver a correrla no cambia nada.
 */
async function up({ context: queryInterface }) {
  if (await queryInterface.tableExists('mensajes')) return;

  await queryInterface.createTable('mensajes', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
    titulo: { type: DataTypes.STRING(100), allowNull: false },
    texto: { type: DataTypes.TEXT, allowNull: false },
    createdAt: { type: DataTypes.DATE, allowNull: false },
    updatedAt: { type: DataTypes.DATE, allowNull: false },
  });
}

async function down({ context: queryInterface }) {
  await queryInterface.dropTable('mensajes');
}

export { up, down };
