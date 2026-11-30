import { Router } from 'express';
import { signIn, signUp, me, logout } from '../controllers/auth.js';
import { authenticated } from '../middleware/session.js';
import { limiter, validated } from '../middleware/security.js';
import { emailField, passwordField, registerFields } from '../validators/common.js';

export const authRoutes = Router();
const loginLimit = limiter(25);
authRoutes.post('/register', loginLimit, ...validated(...registerFields()), signUp);
authRoutes.post('/login', loginLimit, ...validated(emailField('correo'), passwordField(1)), signIn);
authRoutes.get('/me', authenticated, me);
authRoutes.post('/logout', logout);
