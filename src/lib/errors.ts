/** Lỗi trả về từ Supabase (PostgREST / Auth), chỉ lấy các trường cần dùng. */
type SupabaseLikeError = { code?: string; message?: string; status?: number }

/**
 * Thông báo do hàm/trigger trong DB viết sẵn bằng tiếng Việt (có dấu).
 * Thông báo kỹ thuật của Postgres luôn là tiếng Anh không dấu nên không lọt qua.
 */
function vietnameseMessage(message: string | undefined): string | null {
  return message && /[À-ỹ]/.test(message) ? message : null
}

/**
 * Đổi lỗi kỹ thuật thành thông báo tiếng Việt cho người dùng.
 * Không đưa chi tiết kỹ thuật (tên bảng, câu SQL, stack) ra giao diện.
 */
export function toUserMessage(error: unknown): string {
  const e = (error ?? {}) as SupabaseLikeError
  switch (e.code) {
    // Hàm nghiệp vụ trong DB dùng RAISE EXCEPTION với thông báo tiếng Việt viết sẵn.
    case 'P0001':
      return vietnameseMessage(e.message) ?? 'Không thực hiện được thao tác'
    case '42501':
      return vietnameseMessage(e.message) ?? 'Bạn không có quyền thực hiện thao tác này'
    case '23505':
      return 'Khách này đã có trong hệ thống (trùng số điện thoại hoặc email)'
    case '23514':
      return vietnameseMessage(e.message) ?? 'Dữ liệu không hợp lệ, vui lòng kiểm tra lại'
    case 'invalid_credentials':
      return 'Email hoặc mật khẩu không đúng'
    case 'rate_limited':
      return 'Bạn đã thử đăng nhập sai quá nhiều lần. Vui lòng đợi 15 phút rồi thử lại.'
    case 'unauthorized':
      return 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại'
    case 'forbidden':
    case 'invalid_request':
      return 'Yêu cầu không hợp lệ, vui lòng tải lại trang'
    case 'same_password':
      return 'Mật khẩu mới phải khác mật khẩu hiện tại'
    case 'weak_password':
      return 'Mật khẩu quá yếu: tối thiểu 10 ký tự, có cả chữ và số'
    case 'invalid_email':
      return 'Email không hợp lệ'
    case 'invalid_role':
    case 'invalid_full_name':
    case 'invalid_team':
      return 'Dữ liệu không hợp lệ, vui lòng kiểm tra lại'
    case 'invalid_filters':
      return 'Bộ lọc không hợp lệ'
    case 'email_exists':
      return 'Email này đã có tài khoản'
    case 'forbidden_target':
      return 'Không đặt lại mật khẩu cho tài khoản admin từ đây. Làm theo runbook trên Supabase Dashboard.'
    case 'reset_failed':
      return 'Chưa đặt lại được mật khẩu, vui lòng thử lại'
    case 'PGRST116':
      return 'Không tìm thấy dữ liệu hoặc bạn không có quyền xem'
  }
  if (e.message === 'Invalid login credentials') return 'Email hoặc mật khẩu không đúng'
  if (e.message === 'Failed to fetch') return 'Không kết nối được máy chủ, vui lòng thử lại'
  return 'Đã có lỗi xảy ra, vui lòng thử lại'
}
