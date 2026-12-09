"use strict";

const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore, Timestamp } = require("firebase-admin/firestore");
const { HttpsError, onCall } = require("firebase-functions/v2/https");
const { defineSecret, defineString } = require("firebase-functions/params");
const { Resend } = require("resend");

initializeApp();

const resendApiKey = defineSecret("RESEND_API_KEY");
const resendFromEmail = defineString("RESEND_FROM_EMAIL");
const MAX_SMAILS_PER_HOUR = 10;
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;

function escapeHtml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function hasRealEmail(user) {
  return typeof user.email === "string" && !user.email.toLowerCase().endsWith("@simple.simplertalk.local");
}

async function consumeSmailRateLimit(uid) {
  const firestore = getFirestore();
  const rateLimitRef = firestore.collection("smailRateLimits").doc(uid);
  const now = Date.now();

  await firestore.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(rateLimitRef);
    const existing = snapshot.exists ? snapshot.data() : {};
    const windowStartedAt = existing.windowStartedAt?.toMillis() || 0;
    const currentCount = Number.isInteger(existing.count) ? existing.count : 0;

    if (now - windowStartedAt < RATE_LIMIT_WINDOW_MS && currentCount >= MAX_SMAILS_PER_HOUR) {
      throw new HttpsError("resource-exhausted", "You have reached the limit of 10 Smails per hour.");
    }

    const sameWindow = now - windowStartedAt < RATE_LIMIT_WINDOW_MS;
    transaction.set(rateLimitRef, {
      windowStartedAt: Timestamp.fromMillis(sameWindow ? windowStartedAt : now),
      count: sameWindow ? currentCount + 1 : 1
    });
  });
}

exports.sendSmail = onCall(
  {
    region: "us-central1",
    secrets: [resendApiKey]
  },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in before sending a Smail.");
    }

    const recipientUid = typeof request.data?.recipientUid === "string" ? request.data.recipientUid : "";
    const subject = typeof request.data?.subject === "string" ? request.data.subject.trim() : "";
    const body = typeof request.data?.body === "string" ? request.data.body.trim() : "";

    if (!recipientUid || !subject || !body || subject.length > 160 || body.length > 10000) {
      throw new HttpsError("invalid-argument", "Choose a recipient and provide a subject and message within the size limits.");
    }
    if (recipientUid === request.auth.uid) {
      throw new HttpsError("invalid-argument", "You cannot send a Smail to yourself.");
    }

    const firestore = getFirestore();
    const senderProfileSnapshot = await firestore.collection("users").doc(request.auth.uid).get();
    if (!senderProfileSnapshot.exists) {
      throw new HttpsError("failed-precondition", "Your Simpler Talk profile is not ready.");
    }
    const senderHandle = senderProfileSnapshot.get("handle");
    if (typeof senderHandle !== "string" || !/^[a-z0-9_]{3,20}$/i.test(senderHandle)) {
      throw new HttpsError("failed-precondition", "Your Simpler Talk @simple identity is not valid.");
    }

    const friendUids = senderProfileSnapshot.get("friends") || [];
    if (!friendUids.includes(recipientUid)) {
      throw new HttpsError("permission-denied", "Smails can only be sent to your friends.");
    }

    let sender;
    let recipient;
    try {
      [sender, recipient] = await Promise.all([
        getAuth().getUser(request.auth.uid),
        getAuth().getUser(recipientUid)
      ]);
    } catch (error) {
      if (error.code === "auth/user-not-found") {
        throw new HttpsError("not-found", "The sender or recipient account could not be found.");
      }
      throw error;
    }

    if (!hasRealEmail(sender)) {
      throw new HttpsError("failed-precondition", "Your sign-in provider does not have an email address for your account.");
    }
    if (!hasRealEmail(recipient)) {
      throw new HttpsError("failed-precondition", "Your friend has no email address on their account.");
    }

    const fromAddress = resendFromEmail.value().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromAddress)) {
      throw new HttpsError("failed-precondition", "Configure RESEND_FROM_EMAIL as a verified email address.");
    }
    await consumeSmailRateLimit(request.auth.uid);

    const resend = new Resend(resendApiKey.value());
    const senderLabel = JSON.stringify(`@${senderHandle}#Smails`);
    const escapedBody = escapeHtml(body).replace(/\r?\n/g, "<br>");
    const { error } = await resend.emails.send({
      from: `${senderLabel} <${fromAddress}>`,
      to: [recipient.email],
      replyTo: sender.email,
      subject,
      text: body,
      html: `<div style="font-family:Arial,sans-serif;white-space:normal">${escapedBody}</div>`
    });

    if (error) {
      console.error("Resend could not deliver a Smail.", error.name || "provider error");
      throw new HttpsError("internal", "The email provider could not deliver this Smail. Check the verified sender configuration.");
    }

    return { sent: true };
  }
);
