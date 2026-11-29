import { useState } from 'react';
import { useSessionStore } from '../stores/session.store';

export function LoginForm() {
  const login = useSessionStore((s) => s.login);
  const [email, setEmail] = useState('');
  const [passphrase, setPassphrase] = useState('');
  return <form onSubmit={(e) => { e.preventDefault(); void login(email, passphrase); }}><input value={email} onChange={(e) => setEmail(e.target.value)} /><input value={passphrase} onChange={(e) => setPassphrase(e.target.value)} /></form>;
}
