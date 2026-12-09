# Simpler Talk

## Sign-in, calls, and Smails setup

- Enable **GitHub** as a sign-in provider in Firebase Authentication and add the GitHub OAuth client ID and secret. Use the callback URL shown by Firebase when configuring the GitHub OAuth app, and add the hosted app domain to Firebase's authorized domains.
- Groups support custom `@alias` and `#alias` mentions, message reactions, and a shared pinned message. Firestore security rules must restrict group reads and writes to group members and call documents/candidate subcollections to the caller and callee. The app stores groups in `groups`, messages in `messages/{roomId}/chats`, and WebRTC signaling in `calls/{callId}` with `callerCandidates` and `calleeCandidates` subcollections.
- Voice and video calls are one-to-one WebRTC calls and require microphone/camera permission over HTTPS (or localhost). Networks that block direct peer connections may also require a TURN relay.
- Smails are delivered by the `sendSmail` Firebase callable function through Resend. The visible sender label is `@handle#Smails`, backed by your verified Resend From address; the signed-in user's Firebase Auth email is used as Reply-To. The function retrieves recipient addresses from Firebase Authentication on the server and does not return those addresses to the Smails composer. Smails can be sent only to friends, with a limit of 10 per sender per hour.
- The **Texting** feed stores public posts in the Firestore `posts` collection. Configure Firestore rules to permit authenticated feed reads, allow post creation only for the authenticated author's UID, and limit reaction updates to the signed-in user's own like/dislike membership. The For you ranking uses post hashtags and likes/dislikes saved in that browser; Following shows posts from friends.
- Main views have static folder entry points and use real paths: `/chats/`, `/friends/`, `/smails/`, `/texting/`, `/profile/?handle={handle}`, `/chat/?handle={handle}`, `/group/?id={id}`, and `/gallery/`. Each folder contains an `index.html`, so these paths work on static hosting and support browser back/forward.
- The root `index.html` is the source of truth for the route pages. After changing it, regenerate the folder entry points with `powershell -ExecutionPolicy Bypass -File .\scripts\generate-static-routes.ps1` and publish the generated folders with the root files.

### Deploy the Smails function

1. Verify a sender address or domain in Resend.
2. Use Node.js 22, then from the project root run `npm install --prefix functions`.
3. Configure the Resend API key with `firebase functions:secrets:set RESEND_API_KEY`.
4. Deploy with `firebase deploy --only functions:sendSmail`. When prompted, set `RESEND_FROM_EMAIL` to the verified Resend address only, for example `smails@your-domain.example`.
5. Firebase Cloud Functions deployment may require the project to use the Blaze billing plan.

The existing Google and email sign-in flows remain available.
