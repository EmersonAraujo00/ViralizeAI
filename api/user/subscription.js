import handler from './[...path].js';
export default function(req, res) { req.query.path = ['subscription']; return handler(req, res); }
