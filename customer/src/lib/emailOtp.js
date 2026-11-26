export function emailOtpErrorMessage(error) {
  if (error?.code === 'email_address_not_authorized') {
    return 'Email sign-in is temporarily unavailable for this address. Try another email or continue with Google.';
  }
  if (error?.status === 429 || error?.code === 'over_email_send_rate_limit' || error?.code === 'over_request_rate_limit') {
    return 'Too many requests. Wait before asking for another code.';
  }
  return error?.message || 'Try again in a moment.';
}
