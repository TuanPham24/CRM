import { z } from 'zod'

/** Mật khẩu mới: khớp cấu hình Auth (tối thiểu 10 ký tự, có chữ và số). */
export const newPasswordSchema = z
  .object({
    password: z
      .string()
      .min(10, 'Tối thiểu 10 ký tự')
      .max(72, 'Tối đa 72 ký tự')
      .regex(/[a-zA-Z]/, 'Cần có chữ cái')
      .regex(/\d/, 'Cần có chữ số'),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Mật khẩu nhập lại không khớp' })
