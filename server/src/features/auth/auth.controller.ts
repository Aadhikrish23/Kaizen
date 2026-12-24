import { Request, Response } from 'express';
import asyncHandler from 'express-async-handler';
import * as authService from './auth.service';
import { SuccessResponse } from '../../types/api';

const setRefreshCookie = (res: Response, token: string) => {
  res.cookie('refreshToken', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
  });
};

/** The refresh cookie, or undefined when it is missing or not plain text (cookie-parser turns "j:{...}" into an object). */
const refreshCookie = (req: Request): string | undefined => {
  const value = req.cookies?.refreshToken;
  return typeof value === 'string' && value ? value : undefined;
};

export const register = asyncHandler(async (req: Request, res: Response) => {
  const { refreshToken, ...data } = await authService.register(req.body);
  setRefreshCookie(res, refreshToken);
  
  const response: SuccessResponse<typeof data> = { success: true, data };
  res.status(201).json(response);
});

export const login = asyncHandler(async (req: Request, res: Response) => {
  const { refreshToken, ...data } = await authService.login(req.body);
  setRefreshCookie(res, refreshToken);
  
  const response: SuccessResponse<typeof data> = { success: true, data };
  res.json(response);
});

export const refresh = asyncHandler(async (req: Request, res: Response) => {
  const token = refreshCookie(req);
  if (!token) {
    res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'No refresh token provided' }});
    return;
  }

  const { refreshToken, accessToken } = await authService.refresh(token);
  setRefreshCookie(res, refreshToken);

  res.json({ success: true, data: { accessToken } });
});

export const logout = asyncHandler(async (req: Request, res: Response) => {
  const token = refreshCookie(req);
  if (token) {
    await authService.logout(token);
  }
  res.clearCookie('refreshToken');
  res.json({ success: true, data: { message: 'Logged out' } });
});

export const forgotPassword = asyncHandler(async (req: Request, res: Response) => {
  // The same answer for every address, so it does not tell who has an account
  res.json({ success: true, data: { emailSent: false, message: authService.FORGOT_PASSWORD_HELP } });
});

export const getMe = asyncHandler(async (req: Request, res: Response) => {
  // @ts-ignore
  const user = req.user;
  res.json({ success: true, data: { user: authService.formatUserResponse(user) } });
});

const signedInId = (req: Request): string => String((req as any).user.id);

export const changePassword = asyncHandler(async (req: Request, res: Response) => {
  const { refreshToken, accessToken } = await authService.changePassword(signedInId(req), req.body.currentPassword, req.body.newPassword);
  setRefreshCookie(res, refreshToken);
  res.json({ success: true, data: { accessToken, message: 'Your password was changed. All other devices are signed out within 15 minutes.' } });
});

export const logoutEverywhere = asyncHandler(async (req: Request, res: Response) => {
  await authService.logoutEverywhere(signedInId(req));
  res.clearCookie('refreshToken');
  res.json({ success: true, data: { message: 'Signed out on all devices' } });
});
