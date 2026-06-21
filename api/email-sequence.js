import handler from './user/[...path].js';
export default function(req, res) { req.query.path = ['email-sequence']; return handler(req, res); }
