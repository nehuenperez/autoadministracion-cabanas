import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

/**
 * Un mensaje guardado para mandar por WhatsApp (cancelación, reglas de
 * ingreso...). El texto puede llevar marcadores como {nombre} o {saldo}, que
 * se completan con los datos de la reserva al enviarlo.
 */
const Mensaje = sequelize.define('Mensaje', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  titulo: {
    type: DataTypes.STRING(100),
    allowNull: false,
  },
  texto: {
    type: DataTypes.TEXT,
    allowNull: false,
  },
}, {
  tableName: 'mensajes',
  timestamps: true,
});

export default Mensaje;
