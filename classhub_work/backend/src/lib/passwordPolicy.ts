export const passwordRequirement = 'Use pelo menos 8 caracteres, com uma letra maiúscula, uma minúscula e um caractere especial.';

export function meetsPasswordPolicy(password: string): boolean {
  return [...password].length >= 8
    && /\p{Lu}/u.test(password)
    && /\p{Ll}/u.test(password)
    && /[\p{P}\p{S}]/u.test(password);
}

export function validatePasswordPolicy(password: string): { valid: boolean; message?: string } {
  return meetsPasswordPolicy(password)
    ? { valid: true }
    : { valid: false, message: passwordRequirement };
}
