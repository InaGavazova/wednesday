# Security

Please report a security problem privately: on the GitHub page of this project, **Security > Report a vulnerability**. Do not open a public issue.

## What the app does

- Passwords are stored as scrypt hashes. Temporary passwords work for 7 days.
- The login cookie is HttpOnly, SameSite=Lax, and Secure over https.
- Too many wrong passwords block further tries for a while.
- The first admin account needs a code that only the server's log shows.
- Permissions are checked on the server for every request.
- Uploaded files open in the browser only if they are pictures, PDF, plain text, sound or video. Everything else is downloaded.
- A client link holds a random 32-character key and shows only the Gantt without internal rows. Anyone with the link can open it until you press **Stop sharing** on the Gantt.

## What you should do

- Use https, and keep the app's own port closed to the internet (`HOST=127.0.0.1`).
- Keep Node.js and the packages up to date.
- Keep backups private: they contain everything, including uploaded files.
