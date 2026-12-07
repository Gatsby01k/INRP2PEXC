/** The Orange Cap, as the table draws it. */
export function CapIcon({ className }: { readonly className?: string | undefined }) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <path d="M2.5 21C2.5 13.8 7.3 8.6 13.2 8.6S23.9 13.8 23.9 21Z" fill="#f04e23" />
      <path d="M2.5 21C2.5 13.8 7.3 8.6 13.2 8.6c.9 0 1.8.1 2.6.4-4.3 1.8-7 6.6-7 12Z" fill="#ff8a5c" />
      <path d="M13.2 9.5c2.3 3 3.4 6.8 3.4 11.5" stroke="#b93814" strokeWidth="1" fill="none" opacity=".55" />
      <path d="M12 21h12.2c3.6 0 6.8.9 6.8 2.3 0 .9-.9 1.6-2.4 1.6H13.4c-.8 0-1.4-.6-1.4-1.4Z" fill="#b93814" />
      <path d="M2.5 21H13v2.4c0 .8-.6 1.4-1.4 1.4H3.9c-.8 0-1.4-.6-1.4-1.4Z" fill="#d6441b" />
      <circle cx="13.2" cy="8.4" r="1.5" fill="#b93814" />
    </svg>
  );
}
