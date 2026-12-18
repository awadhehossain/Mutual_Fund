const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const { rateLimit } = require('express-rate-limit');

const env = require('./config/env');
const { pool } = require('./config/db');
const requestId = require('./middleware/requestId');
const authenticate = require('./middleware/authenticate');
const { rateLimitHandler } = require('./middleware/rateLimitHandler');
const { errorHandler, notFound } = require('./middleware/errorHandler');
const fundRoutes = require('./modules/funds/fund.routes');
const { authRoutes, meRoutes } = require('./modules/identity/auth.routes');
const adminRoutes = require('./modules/administration/admin.routes');
const { manageRoutes, reviewRoutes, amcRoutes } = require('./modules/funds/manage.routes');
const watchlistRoutes = require('./modules/watchlist/watchlist.routes');
const {
  campaignRoutes,
  contributionRoutes,
  organizerRoutes,
  adminCampaignRoutes,
  adminSettingsRoutes,
} = require('./modules/crowdfunding/campaign.routes');
const { investmentRequestRoutes, withdrawalRequestRoutes, portfolioRoutes, adminRequestRoutes } = require('./modules/portfolio/portfolio.routes');
const notificationRoutes = require('./modules/notifications/notification.routes');
const { complaintRoutes, adminComplaintRoutes } = require('./modules/complaints/complaint.routes');
const { expertRoutes, myExpertRoutes, consultationRoutes } = require('./modules/consultations/consultation.routes');
const { assistantRoutes, adminAiRoutes } = require('./modules/assistant/assistant.routes');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(requestId);
  app.use(helmet());
  // Only the frontend's own origin may call the API from a browser; credentials allow the refresh cookie.
  app.use(cors({ origin: env.corsOrigins, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  if (env.nodeEnv !== 'test') {
    app.use(
      env.apiPrefix,
      rateLimit({ windowMs: 60 * 1000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false, handler: rateLimitHandler() }),
    );
    app.use(
      `${env.apiPrefix}/funds`,
      rateLimit({
        windowMs: 60 * 1000,
        limit: 60,
        skip: (req) => req.method === 'GET',
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        handler: rateLimitHandler('Too many changes in a short time. Please wait a minute.'),
      }),
    );
  }

  // Sets req.user from "Authorization: Bearer <token>" (guests continue without it).
  app.use(authenticate);

  app.get(`${env.apiPrefix}/health`, async (_req, res) => {
    let database = 'ok';
    try {
      await pool.query('SELECT 1');
    } catch {
      database = 'unreachable';
    }
    res.status(database === 'ok' ? 200 : 503).json({ success: database === 'ok', data: { api: 'ok', database } });
  });

  app.use(`${env.apiPrefix}/auth`, authRoutes);
  app.use(`${env.apiPrefix}/users/me`, meRoutes);
  app.use(`${env.apiPrefix}/admin/reviews`, reviewRoutes);
  app.use(`${env.apiPrefix}/admin/campaigns`, adminCampaignRoutes);
  app.use(`${env.apiPrefix}/admin/settings`, adminSettingsRoutes);
  app.use(`${env.apiPrefix}/admin/requests`, adminRequestRoutes);
  app.use(`${env.apiPrefix}/admin/complaints`, adminComplaintRoutes);
  app.use(`${env.apiPrefix}/admin/ai`, adminAiRoutes);
  app.use(`${env.apiPrefix}/admin`, adminRoutes);
  app.use(`${env.apiPrefix}/funds`, fundRoutes);
  app.use(`${env.apiPrefix}/manage`, manageRoutes);
  app.use(`${env.apiPrefix}/amcs`, amcRoutes);
  app.use(`${env.apiPrefix}/watchlist`, watchlistRoutes);
  app.use(`${env.apiPrefix}/campaigns`, campaignRoutes);
  app.use(`${env.apiPrefix}/contributions`, contributionRoutes);
  app.use(`${env.apiPrefix}/organizer`, organizerRoutes);
  app.use(`${env.apiPrefix}/investment-requests`, investmentRequestRoutes);
  app.use(`${env.apiPrefix}/withdrawal-requests`, withdrawalRequestRoutes);
  app.use(`${env.apiPrefix}/portfolio`, portfolioRoutes);
  app.use(`${env.apiPrefix}/notifications`, notificationRoutes);
  app.use(`${env.apiPrefix}/complaints`, complaintRoutes);
  app.use(`${env.apiPrefix}/experts`, expertRoutes);
  app.use(`${env.apiPrefix}/expert`, myExpertRoutes);
  app.use(`${env.apiPrefix}/consultations`, consultationRoutes);
  app.use(`${env.apiPrefix}/assistant`, assistantRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
