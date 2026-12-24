// Test IDs for the auth feature (login, register, password reset, logout).
// Add new keys here as you wire up additional auth UI; see ./index.js for
// the recipe to add a new feature file.
//
// Directive:
//   - Keys are camelCase, values are kebab-case shaped as `<feature>-<element>`
//     (or `<feature>-<element>-<qualifier>` when an element repeats). Examples:
//     'login-submit-button', 'cart-quantity-input', 'product-card-image'.
//   - Reference them in JSX as `data-testid={LOGIN.submitButton}`.
//
// Why kebab-case values: they are matched with CSS attribute selectors
// (`[data-testid="login-submit-button"]`), so they stay lowercase and
// hyphenated rather than carrying the casing of the JS key.

export const LOGIN = {
	emailInput: 'login-email-input',
	passwordInput: 'login-password-input',
	submitButton: 'login-submit-button',
	forgotPasswordLink: 'login-forgot-password-link',
};

// Around a password, wherever it is asked for: the shared error box and method
// switch, then the four one-card screens and the notice in the app.
export const EMAIL_AUTH = {
	error: 'auth-error',
	methodSwitch: 'auth-method-switch',
	google: 'auth-google-btn',
	googlePage: 'google-return-page',
	googleLogin: 'google-return-login-link',
	googleIdentity: 'signup-google-identity',
	googleClear: 'signup-google-clear-btn',

	forgotPage: 'forgot-password-page',
	forgotEmail: 'forgot-password-email-input',
	forgotSubmit: 'forgot-password-submit-btn',
	forgotAgain: 'forgot-password-again-btn',

	resetPage: 'reset-password-page',
	resetPassword: 'reset-password-input',
	resetSubmit: 'reset-password-submit-btn',
	resetAskAgain: 'reset-password-ask-again-link',

	verifyPage: 'verify-email-page',
	verifyContinue: 'verify-email-continue-link',
	verifyRetry: 'verify-email-retry-btn',

	changePage: 'change-password-page',
	changeCurrent: 'change-password-current-input',
	changeNew: 'change-password-new-input',
	changeSubmit: 'change-password-submit-btn',
	changeLink: 'nav-change-password-link',

	confirmNotice: 'confirm-email-notice',
	confirmResend: 'confirm-email-resend-btn',
	confirmAnswer: 'confirm-email-answer',
};

export const LOGOUT = {
	button: 'logout-button',
};

// The WhatsApp code form.
//
// Values are the ones already in the DOM (`otp-*`), so moving the component
// onto the registry did not invalidate anything that referenced them.
export const AUTH = {
	phoneStep: 'otp-phone-step',
	phoneInput: 'otp-phone-input',
	phoneHint: 'otp-phone-hint',
	phoneError: 'otp-phone-error',
	sendBtn: 'otp-send-btn',
	blockedReason: 'otp-blocked-reason',

	codeStep: 'otp-code-step',
	codeInput: 'otp-code-input',
	sentTo: 'otp-sent-to',
	changePhone: 'otp-change-phone-btn',
	verifyBtn: 'otp-verify-btn',
	resendBtn: 'otp-resend-btn',
	notice: 'otp-notice',

	error: 'otp-error',
	// The resend offered inside the error itself, for the failures where that
	// is the actual next move.
	errorResend: 'otp-error-resend',
};

export const SIGNUP = {
	roleCreator: 'signup-role-creator',
	roleBrand: 'signup-role-brand',
	nameInput: 'signup-name-input',
	nameError: 'signup-name-error',
	emailInput: 'signup-email-input',
	passwordInput: 'signup-password-input',
	phoneInput: 'signup-phone-input',
	submitButton: 'signup-submit-btn',
	blockedReason: 'signup-blocked-reason',
	managerNameInput: 'signup-manager-name-input',
	managerNameError: 'signup-manager-name-error',
	managerDesignationInput: 'signup-manager-designation-input',
	managerEmailInput: 'signup-manager-email-input',
	managerEmailError: 'signup-manager-email-error',
	terms: 'signup-terms-checkbox',
	termsError: 'signup-terms-error',
};
