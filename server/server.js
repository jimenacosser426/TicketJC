const express = require('express');
const { PUBLIC_DIR } = require('./config/paths');
const resolveSessionRole = require('./middleware/sessionRole');
const errorHandler = require('./middleware/errorHandler');

const sessionRoutes = require('./routes/session.routes');
const ticketsRoutes = require('./routes/tickets.routes');
const notificationsRoutes = require('./routes/notifications.routes');
const guidesRoutes = require('./routes/guides.routes');
const adminRoutes = require('./routes/admin.routes');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '2mb' }));
app.use(express.static(PUBLIC_DIR));

app.use('/api', resolveSessionRole);

app.use('/api/session', sessionRoutes);
app.use('/api/tickets', ticketsRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/guides', guidesRoutes);
app.use('/api/admin', adminRoutes);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Endpoint no encontrado en TicketJC' });
});

app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`TicketJC escuchando en http://localhost:${PORT}`);
});