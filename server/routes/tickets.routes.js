const express = require('express');
const {
  listTickets,
  getTicketById,
  createTicket,
  updateTicketStatus,
  assignTicket,
  addTicketMessage,
  submitTicketCsat,
  deleteTicket
} = require('../controllers/tickets.controller');

const router = express.Router();

router.get('/', listTickets);
router.get('/:id', getTicketById);
router.post('/', createTicket);
router.patch('/:id/status', updateTicketStatus);
router.patch('/:id/assign', assignTicket);
router.post('/:id/messages', addTicketMessage);
router.post('/:id/csat', submitTicketCsat);
router.delete('/:id', deleteTicket);

module.exports = router;