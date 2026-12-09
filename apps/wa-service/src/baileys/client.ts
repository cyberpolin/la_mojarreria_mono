import {
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  makeWASocket,
  type AnyMessageContent,
  type BaileysEventMap,
  type WAMessageKey,
  type WASocket,
  proto,
} from "@whiskeysockets/baileys";
import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { open, readFile, rm, unlink } from "node:fs/promises";
import { join } from "node:path";
import type { Logger } from "pino";
import qrcode from "qrcode-terminal";
import type { AppConfig } from "../config.js";
import { getCampaignForPhone } from "../services/campaignStore.js";
import { notifySubscriptionReply } from "../services/backendWebhook.js";
import { isAutoresponseTestPhone } from "../services/autoresponseTestPhoneStore.js";
import { createBotReply } from "../services/botServiceClient.js";
import {
  listConversationMessages,
  recordConversationMessage,
} from "../services/conversationStore.js";
import { activateDummyRegistry } from "../services/dummyRegistryApi.js";
import { recordInboundContact } from "../services/inboundContactStore.js";
import { recordDebugLog } from "../services/debugLogStore.js";
import { recordReceivedMessageLog } from "../services/receivedMessageLogStore.js";
import { openSessionAuthState, type SessionAuthState } from "./authState.js";
import {
  openMessageRetryStore,
  type MessageRetryStore,
} from "../services/messageRetryStore.js";
import {
  getConnectionSessionIssue,
  resetConnectionSessionIssue,
  resetSessionIssue,
  type ConnectionSessionIssue,
} from "../services/sessionIssueStore.js";
import {
  activateRegistry,
  getRegistryRecord,
} from "../services/registryStore.js";
import { dispatchWebhookEvent } from "../services/webhookDispatcher.js";
import {
  getTakuConnectionBotConfig,
  isTakuScheduleActive,
} from "../services/takuApiClient.js";
import {
  formatLocationBody,
  readLocationFromWhatsApp,
} from "../utils/locationMessage.js";
import {
  chatJidFromRecipient,
  digitsFromWhatsAppId,
  firstDirectChatPhone,
  phoneFromWhatsAppJid,
} from "../utils/phone.js";

type MessagesUpsert = BaileysEventMap["messages.upsert"];
type MessagesUpdate = BaileysEventMap["messages.update"];
type MessageReceiptUpdate = BaileysEventMap["message-receipt.update"];
export type WaServiceState =
  | "INACTIVE"
  | "STARTING"
  | "ACTIVE"
  | "STOPPING"
  | "ERROR";

export type WaServiceStatus = {
  active: boolean;
  connected: boolean;
  connection: "connecting" | "open" | "close";
  hasQr: boolean;
  phone: string | null;
  state: WaServiceState;
  lastChangedAt: string;
};

type StatusChangeHandler = (
  status: WaServiceStatus,
  reason: string,
) => void | Promise<void>;

type WhatsAppClientOptions = {
  connectionId?: string;
  businessId?: string | null;
};

function getLockFile(connectionId: string): string {
  return connectionId === "default"
    ? "/tmp/mojarreria-wa-service.lock"
    : `/tmp/mojarreria-wa-service-${connectionId}.lock`;
}

function getDisconnectStatusCode(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) {
    return undefined;
  }

  const output = "output" in error ? error.output : undefined;
  if (
    typeof output !== "object" ||
    output === null ||
    !("statusCode" in output)
  ) {
    return undefined;
  }

  return typeof output.statusCode === "number" ? output.statusCode : undefined;
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "EPERM"
    );
  }
}

function getMessageText(
  message: proto.IMessage | null | undefined,
): string | null {
  if (!message) {
    return null;
  }

  if (message.conversation) {
    return message.conversation.trim();
  }

  if (message.extendedTextMessage?.text) {
    return message.extendedTextMessage.text.trim();
  }

  if (message.imageMessage?.caption) {
    return message.imageMessage.caption.trim();
  }

  if (message.videoMessage?.caption) {
    return message.videoMessage.caption.trim();
  }

  if (message.buttonsResponseMessage?.selectedDisplayText) {
    return message.buttonsResponseMessage.selectedDisplayText.trim();
  }

  if (message.buttonsResponseMessage?.selectedButtonId) {
    return message.buttonsResponseMessage.selectedButtonId.trim();
  }

  if (message.listResponseMessage?.title) {
    return message.listResponseMessage.title.trim();
  }

  return null;
}

function getMessageTimestamp(message: proto.IWebMessageInfo): string {
  const timestamp = message.messageTimestamp;

  if (typeof timestamp === "number") {
    return new Date(timestamp * 1000).toISOString();
  }

  if (typeof timestamp === "bigint") {
    return new Date(Number(timestamp) * 1000).toISOString();
  }

  return new Date().toISOString();
}

export class WhatsAppClient {
  private socket: WASocket | null = null;
  private isStopping = false;
  private desiredActive = false;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private latestQr: string | null = null;
  private connectionStatus: "connecting" | "open" | "close" = "close";
  private serviceState: WaServiceState = "INACTIVE";
  private lastChangedAt = new Date().toISOString();
  private statusChangeHandler: StatusChangeHandler | null = null;
  private pairedPhone: string | null = null;
  private phoneByLid = new Map<string, string>();
  private retryStore: MessageRetryStore | null = null;
  // Opened once and reused across reconnects; closed on shutdown/reset.
  private authState: SessionAuthState | null = null;
  private lockAcquired = false;
  private saveChain: Promise<void> = Promise.resolve();
  private saveCreds: (() => Promise<void>) | null = null;
  private loggedOutRecoveries = 0;

  constructor(
    private readonly config: AppConfig,
    private readonly logger: Logger,
    private readonly options: WhatsAppClientOptions = {},
  ) {}

  setStatusChangeHandler(handler: StatusChangeHandler): void {
    this.statusChangeHandler = handler;
  }

  async connect(reason = "socket_connect"): Promise<void> {
    if (this.socket && this.connectionStatus !== "close") {
      return;
    }

    const lockAcquired = await this.acquireLock();
    if (!lockAcquired) {
      this.logger.error(
        { lockFile: this.lockFile },
        "WhatsApp socket start rejected because lock is active",
      );
      recordDebugLog({
        level: "error",
        event: "whatsapp_socket_start_rejected_lock_active",
        data: { lockFile: this.lockFile },
      });
      return;
    }

    this.isStopping = false;
    this.connectionStatus = "connecting";
    this.updateServiceState("STARTING", reason);

    if (this.socket) {
      this.socket.end(undefined);
      this.socket = null;
    }

    let socket: WASocket;
    try {
      this.authState ??= await openSessionAuthState(
        this.config.whatsappAuthDir,
        this.logger,
      );
      const { state, saveCreds } = this.authState;
      this.pairedPhone =
        phoneFromWhatsAppJid(state.creds.me?.id ?? "") ?? this.pairedPhone;
      this.saveCreds = saveCreds;
      const { version } = await fetchLatestBaileysVersion();
      const baileysLogger = this.logger.child({ module: "baileys" });

      socket = makeWASocket({
        version,
        browser: this.config.waBrowser,
        auth: {
          creds: state.creds,
          keys: makeCacheableSignalKeyStore(state.keys, baileysLogger),
        },
        syncFullHistory: false,
        logger: baileysLogger,
        markOnlineOnConnect: false,
        retryRequestDelayMs: 500,
        maxMsgRetryCount: 5,
        // Keep Baileys' default history policy (everything but FULL). Turning
        // all of it off hides the initial LID mappings, which Baileys 7 warns
        // causes session errors. We only act on new "notify" messages, so
        // synced history is never answered.
        getMessage: async (key) =>
          key.id ? this.loadRememberedMessage(key.id) : undefined,
      });
    } catch (error) {
      await this.releaseLock();
      throw error;
    }

    this.socket = socket;

    socket.ev.on("creds.update", () => {
      this.enqueueSaveCreds("creds.update");
    });
    socket.ev.on("connection.update", (update) => {
      if (this.socket !== socket) return;
      const statusCode =
        update.connection === "close"
          ? getDisconnectStatusCode(update.lastDisconnect?.error)
          : undefined;
      recordDebugLog({
        event: "baileys_connection_update",
        data: {
          connectionId: this.connectionId,
          connection: update.connection,
          hasQr: Boolean(update.qr),
          statusCode,
          receivedPendingNotifications: update.receivedPendingNotifications,
          isNewLogin: update.isNewLogin,
        },
      });

      if (update.qr) {
        this.loggedOutRecoveries = 0;
        this.latestQr = update.qr;
        this.logger.info(
          "Scan this QR code with WhatsApp to connect the service",
        );
        qrcode.generate(update.qr, { small: true });
      }

      if (update.connection === "open") {
        this.latestQr = null;
        this.connectionStatus = "open";
        this.pairedPhone =
          phoneFromWhatsAppJid(socket.user?.id ?? "") ?? this.pairedPhone;
        this.updateServiceState("ACTIVE", "connected");
        this.logger.info("WhatsApp socket connected");
      }

      if (update.connection === "close") {
        this.connectionStatus = "close";
        const statusCode = getDisconnectStatusCode(
          update.lastDisconnect?.error,
        );
        const loggedOut = statusCode === DisconnectReason.loggedOut;

        this.logger.warn(
          { statusCode, loggedOut },
          "WhatsApp socket disconnected",
        );

        if (!this.isStopping && !loggedOut) {
          this.updateServiceState("ERROR", "disconnected");
          this.scheduleReconnect();
        } else if (loggedOut) {
          this.updateServiceState("ERROR", "logged_out");
          if (this.desiredActive && this.loggedOutRecoveries < 2) {
            this.loggedOutRecoveries += 1;
            void this.recoverLoggedOutSession();
          }
        } else {
          this.updateServiceState("INACTIVE", "stopped");
        }
      }
    });

    socket.ev.on("messages.upsert", (event) => {
      void this.handleMessagesUpsert(event);
    });
    socket.ev.on("messages.update", (updates) => {
      this.handleMessagesUpdate(updates);
    });
    socket.ev.on("message-receipt.update", (updates) => {
      this.handleMessageReceiptUpdate(updates);
    });
    // Baileys 7 reports phone number <-> LID pairs it learns here (this
    // replaced the 6.x chats.phoneNumberShare event).
    socket.ev.on("lid-mapping.update", ({ lid, pn }) => {
      const phone = phoneFromWhatsAppJid(pn);
      if (phone) {
        this.phoneByLid.set(lid, phone);
      }
    });
  }

  async start(reason = "manual_activate"): Promise<void> {
    this.desiredActive = true;
    recordDebugLog({
      event: "autoresponse_enabled",
      data: { reason, connection: this.connectionStatus },
    });
    await this.connect(reason);

    if (this.connectionStatus === "open") {
      this.updateServiceState("ACTIVE", reason);
    }
  }

  async stop(reason = "manual_deactivate"): Promise<void> {
    this.desiredActive = false;
    recordDebugLog({
      event: "autoresponse_disabled_socket_kept_alive",
      data: { reason, connection: this.connectionStatus },
    });
    this.updateServiceState(
      this.connectionStatus === "open" ? "ACTIVE" : "INACTIVE",
      reason,
    );
  }

  async shutdown(reason = "shutdown"): Promise<void> {
    this.logger.info({ reason }, "starting clean WhatsApp socket shutdown");
    this.isStopping = true;
    this.desiredActive = false;
    this.updateServiceState("STOPPING", reason);

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.socket) {
      await this.flushCreds("shutdown");
      this.socket.end(undefined);
      this.socket = null;
    } else {
      await this.flushCreds("shutdown");
    }

    await this.releaseLock();
    this.closeRetryStore();
    this.authState?.close();
    this.authState = null;
    this.latestQr = null;
    this.connectionStatus = "close";
    this.updateServiceState("INACTIVE", "stopped");
  }

  async resetSession(reason = "reset_session"): Promise<void> {
    await this.shutdown(reason);
    await rm(this.config.whatsappAuthDir, { recursive: true, force: true });
    this.latestQr = null;
    this.pairedPhone = null;
    this.phoneByLid.clear();

    resetSessionIssue();
    resetConnectionSessionIssue(this.connectionId);
    recordDebugLog({
      level: "warn",
      event: "whatsapp_auth_session_reset",
      data: { reason, authDir: this.config.whatsappAuthDir },
    });
    await this.connect(reason);
  }

  private async recoverLoggedOutSession(): Promise<void> {
    const resume = this.desiredActive;
    try {
      await this.resetSession("logged_out_recover_qr");
      if (resume) this.desiredActive = true;
    } catch (error) {
      this.logger.error(
        { err: error, connectionId: this.connectionId },
        "failed to recover logged out WhatsApp session",
      );
      recordDebugLog({
        level: "error",
        event: "whatsapp_logged_out_recover_failed",
        data: {
          connectionId: this.connectionId,
          message: error instanceof Error ? error.message : String(error),
        },
      });
    }
  }

  private async acquireLock(): Promise<boolean> {
    const lockFile = this.lockFile;
    if (this.lockAcquired) {
      return true;
    }

    try {
      const handle = await open(
        lockFile,
        constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY,
        0o600,
      );
      await handle.writeFile(`${process.pid}\n`, "utf8");
      await handle.close();
      this.lockAcquired = true;
      this.logger.info(
        { lockFile, pid: process.pid },
        "WhatsApp socket lock acquired",
      );
      recordDebugLog({
        event: "whatsapp_socket_lock_acquired",
        data: { lockFile, pid: process.pid },
      });
      return true;
    } catch (error) {
      if (
        typeof error !== "object" ||
        error === null ||
        !("code" in error) ||
        error.code !== "EEXIST"
      ) {
        throw error;
      }
    }

    const rawPid = await readFile(lockFile, "utf8").catch(() => "");
    const existingPid = Number(rawPid.trim());
    if (
      Number.isInteger(existingPid) &&
      existingPid > 0 &&
      isProcessAlive(existingPid)
    ) {
      this.logger.warn(
        { lockFile, existingPid },
        "WhatsApp socket lock is active",
      );
      recordDebugLog({
        level: "warn",
        event: "whatsapp_socket_lock_active",
        data: { lockFile, existingPid },
      });
      return false;
    }

    this.logger.warn(
      { lockFile, existingPid: rawPid.trim() || null },
      "Removing stale WhatsApp socket lock",
    );
    await unlink(lockFile).catch(() => undefined);
    return this.acquireLock();
  }

  private enqueueSaveCreds(reason: string): void {
    this.logger.info({ reason }, "queueing WhatsApp creds.update save");
    recordDebugLog({
      event: "whatsapp_creds_update_queued",
      data: { reason },
    });

    this.saveChain = this.saveChain
      .then(async () => {
        if (!this.saveCreds) {
          return;
        }

        this.logger.info({ reason }, "running WhatsApp creds.update save");
        await this.saveCreds();
      })
      .catch((error: unknown) => {
        this.logger.error(
          { err: error, reason },
          "failed to save WhatsApp credentials",
        );
        recordDebugLog({
          level: "error",
          event: "whatsapp_creds_save_failed",
          data: {
            reason,
            error: error instanceof Error ? error.message : "Unknown error",
          },
        });
      });
  }

  private async flushCreds(reason: string): Promise<void> {
    await this.saveChain;

    if (this.saveCreds) {
      try {
        this.logger.info({ reason }, "running final WhatsApp credentials save");
        await this.saveCreds();
      } catch (error) {
        this.logger.error(
          { err: error, reason },
          "failed final WhatsApp credentials save",
        );
        recordDebugLog({
          level: "error",
          event: "whatsapp_creds_final_save_failed",
          data: {
            reason,
            error: error instanceof Error ? error.message : "Unknown error",
          },
        });
      }
    }

    this.logger.info({ reason }, "final WhatsApp credentials save finished");
    recordDebugLog({
      event: "whatsapp_creds_final_save_finished",
      data: { reason },
    });
  }

  private async releaseLock(): Promise<void> {
    if (!this.lockAcquired) {
      return;
    }

    const lockFile = this.lockFile;
    await unlink(lockFile).catch((error: unknown) => {
      this.logger.warn(
        { err: error, lockFile },
        "failed to release WhatsApp socket lock",
      );
    });
    this.lockAcquired = false;
    this.logger.info({ lockFile }, "WhatsApp socket lock released");
    recordDebugLog({
      event: "whatsapp_socket_lock_released",
      data: { lockFile },
    });
  }

  private get connectionId(): string {
    return this.options.connectionId ?? "default";
  }

  private get businessId(): string | null {
    return this.options.businessId ?? null;
  }

  private get isDefaultConnection(): boolean {
    return this.connectionId === "default";
  }

  private get lockFile(): string {
    return getLockFile(this.connectionId);
  }

  async sendSubscriptionMessage(params: {
    name: string;
    phone: string;
  }): Promise<string> {
    return this.sendTextMessage({
      phone: params.phone,
      text: `Hola ${params.name}, gracias por registrarte en La Mojarrería. Responde SI para confirmar tu registro y recibir tus papas gratis.`,
    });
  }

  async sendAlreadyRegisteredMessage(params: {
    phone: string;
  }): Promise<string> {
    return this.sendTextMessage({
      phone: params.phone,
      text: "Este número ya está registrado. Si aún no has pedido tus papas gratis, solo haz un pedido. Si ya las usaste, estate pendiente, pronto te enviaremos promociones.",
    });
  }

  async sendTextMessage(params: {
    phone: string;
    text: string;
  }): Promise<string> {
    if (!this.socket) {
      throw new Error("WhatsApp socket is not initialized");
    }

    if (this.connectionStatus !== "open") {
      throw new Error(
        `WhatsApp socket is not connected; current status is ${this.connectionStatus}`,
      );
    }

    const content: AnyMessageContent = {
      text: params.text,
    };

    const response = await this.socket.sendMessage(
      chatJidFromRecipient(params.phone),
      content,
    );
    const messageId = response?.key.id;

    if (!messageId) {
      throw new Error("WhatsApp did not return a message id");
    }

    if (response.message) {
      this.rememberMessage(messageId, response.message);
    }

    await recordConversationMessage({
      filePath: this.config.conversationStoreFile,
      phone: params.phone,
      text: params.text,
      messageId,
      direction: "outbound",
      timestamp: new Date().toISOString(),
    });

    return messageId;
  }

  async sendImageMessage(params: {
    phone: string;
    imageUrl: string;
    caption?: string;
  }): Promise<string> {
    if (!this.socket) {
      throw new Error("WhatsApp socket is not initialized");
    }
    if (this.connectionStatus !== "open") {
      throw new Error(
        `WhatsApp socket is not connected; current status is ${this.connectionStatus}`,
      );
    }
    if (!params.imageUrl.startsWith("https://")) {
      throw new Error("Image URL must be https");
    }

    const caption = params.caption?.trim() || undefined;
    const content: AnyMessageContent = {
      image: { url: params.imageUrl },
      caption,
    };
    const response = await this.socket.sendMessage(
      chatJidFromRecipient(params.phone),
      content,
    );
    const messageId = response?.key.id;
    if (!messageId) {
      throw new Error("WhatsApp did not return a message id");
    }
    if (response.message) {
      this.rememberMessage(messageId, response.message);
    }
    await recordConversationMessage({
      filePath: this.config.conversationStoreFile,
      phone: params.phone,
      text: caption ?? "Foto",
      messageId,
      direction: "outbound",
      timestamp: new Date().toISOString(),
    });
    return messageId;
  }

  async listGroups(): Promise<
    Array<{ id: string; subject: string; size: number }>
  > {
    if (!this.socket) {
      throw new Error("WhatsApp socket is not initialized");
    }
    if (this.connectionStatus !== "open") {
      throw new Error(
        `WhatsApp socket is not connected; current status is ${this.connectionStatus}`,
      );
    }
    const participating = await this.socket.groupFetchAllParticipating();
    return Object.values(participating)
      .map((group) => ({
        id: group.id,
        subject: group.subject?.trim() || "Grupo",
        size: group.participants?.length ?? 0,
      }))
      .sort((left, right) => left.subject.localeCompare(right.subject, "es"));
  }

  getStatus(): {
    active: boolean;
    connected: boolean;
    connection: "connecting" | "open" | "close";
    hasQr: boolean;
    phone: string | null;
    state: WaServiceState;
    lastChangedAt: string;
    sessionIssue: ConnectionSessionIssue;
  } {
    return {
      active: this.desiredActive,
      connected: this.connectionStatus === "open",
      connection: this.connectionStatus,
      hasQr: this.latestQr !== null,
      phone:
        phoneFromWhatsAppJid(this.socket?.user?.id ?? "") ?? this.pairedPhone,
      state: this.serviceState,
      lastChangedAt: this.lastChangedAt,
      sessionIssue: getConnectionSessionIssue(this.connectionId),
    };
  }

  getLatestQr(): string | null {
    return this.latestQr;
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.isStopping) {
      return;
    }

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.isStopping) {
        return;
      }

      void this.connect("reconnect").catch((error: unknown) => {
        this.logger.error(
          { err: error },
          "failed to reconnect WhatsApp socket",
        );
        this.updateServiceState("ERROR", "reconnect_failed");
        this.scheduleReconnect();
      });
    }, 5000);
  }

  private updateServiceState(state: WaServiceState, reason: string): void {
    const stateChanged = this.serviceState !== state;
    this.serviceState = state;
    this.lastChangedAt = new Date().toISOString();

    if (!stateChanged && reason !== "startup") {
      return;
    }

    const status = this.getStatus();
    this.logger.info({ status, reason }, "WhatsApp service status changed");

    if (!this.statusChangeHandler) {
      return;
    }

    void Promise.resolve(this.statusChangeHandler(status, reason)).catch(
      (error: unknown) => {
        this.logger.error(
          { err: error, status, reason },
          "failed to notify WhatsApp service status change",
        );
      },
    );
  }

  private async handleMessagesUpsert(event: MessagesUpsert): Promise<void> {
    recordDebugLog({
      event: "baileys_messages_upsert",
      data: {
        type: event.type,
        messageCount: event.messages.length,
        messageIds: event.messages
          .map((message) => message.key.id)
          .filter(Boolean),
        remoteJids: event.messages
          .map((message) => message.key.remoteJid)
          .filter(Boolean),
      },
    });

    const messagesToProcess = event.messages.filter(
      (message) => event.type === "notify" || message.key.fromMe,
    );

    if (messagesToProcess.length === 0) {
      recordDebugLog({
        event: "baileys_messages_upsert_skipped",
        data: {
          reason: "not_notify_or_from_me",
          type: event.type,
          messageCount: event.messages.length,
        },
      });
      return;
    }

    await Promise.all(
      messagesToProcess.map((message) => this.handleIncomingMessage(message)),
    );
  }

  private handleMessagesUpdate(updates: MessagesUpdate): void {
    for (const { key, update } of updates) {
      if (key.id && update.message) {
        this.rememberMessage(key.id, update.message);
      }

      this.logger.info(
        {
          messageId: key.id,
          remoteJid: key.remoteJid,
          fromMe: key.fromMe,
          status: update.status,
        },
        "WhatsApp message update",
      );
    }
  }

  private handleMessageReceiptUpdate(updates: MessageReceiptUpdate): void {
    for (const { key, receipt } of updates) {
      this.logger.info(
        {
          messageId: key.id,
          remoteJid: key.remoteJid,
          fromMe: key.fromMe,
          receipt,
        },
        "WhatsApp message receipt update",
      );
    }
  }

  private resolveGroupSenderPhone(
    message: proto.IWebMessageInfo & {
      key: WAMessageKey & { senderPn?: string; participantPn?: string };
    },
  ) {
    const participant = message.key.participant ?? undefined;
    // Baileys 7 puts the phone-number JID of a LID participant in
    // participantAlt; senderPn/participantPn are the 6.x names.
    const participantAlt = message.key.participantAlt?.endsWith(
      "@s.whatsapp.net",
    )
      ? message.key.participantAlt
      : undefined;
    return (
      digitsFromWhatsAppId(participantAlt) ??
      digitsFromWhatsAppId(message.key.senderPn) ??
      digitsFromWhatsAppId(message.key.participantPn) ??
      digitsFromWhatsAppId(participant) ??
      (participant ? (this.phoneByLid.get(participant) ?? null) : null)
    );
  }

  private async handleIncomingMessage(
    message: proto.IWebMessageInfo & {
      key: WAMessageKey & { senderPn?: string; participantPn?: string };
    },
  ): Promise<void> {
    const remoteJid = message.key.remoteJid;
    const isGroup = Boolean(remoteJid?.endsWith("@g.us"));
    if (!remoteJid) {
      recordDebugLog({
        event: "whatsapp_message_skipped_jid",
        data: {
          messageId: message.key.id,
          remoteJid,
          fromMe: message.key.fromMe,
          reason: "missing_remote_jid",
        },
      });
      return;
    }

    const direction = message.key.fromMe ? "outbound" : "inbound";
    const altJid =
      typeof message.key.remoteJidAlt === "string"
        ? message.key.remoteJidAlt
        : undefined;
    const phone = isGroup
      ? remoteJid
      : direction === "outbound"
        ? (phoneFromWhatsAppJid(remoteJid) ??
          phoneFromWhatsAppJid(altJid ?? "") ??
          (remoteJid ? (this.phoneByLid.get(remoteJid) ?? null) : null))
        : (firstDirectChatPhone(message.key.senderPn, altJid, remoteJid) ??
          (remoteJid ? (this.phoneByLid.get(remoteJid) ?? null) : null));
    const location = readLocationFromWhatsApp(message.message);
    const rawText =
      getMessageText(message.message) ??
      (location ? formatLocationBody(location) : null);
    const senderName = message.pushName?.trim();
    const senderPhone =
      isGroup && direction === "inbound"
        ? this.resolveGroupSenderPhone(message)
        : null;
    const text = rawText;
    const messageId = message.key.id;

    if (messageId && message.message) {
      this.rememberMessage(messageId, message.message);
    }

    this.logger.info(
      {
        id: message.key.id,
        phone,
        text,
        direction,
        json: JSON.stringify(message, null, 2),
      },
      "received WhatsApp message",
    );
    recordDebugLog({
      event: "whatsapp_message_received",
      data: {
        messageId,
        phone,
        direction,
        hasText: Boolean(text),
        hasLocation: Boolean(location),
        active: this.desiredActive,
        connection: this.connectionStatus,
      },
    });
    recordReceivedMessageLog({
      phone,
      source: "app_message",
      data: {
        messageId,
        direction,
        hasText: Boolean(text),
        hasLocation: Boolean(location),
        remoteJid,
      },
    });
    if (!phone || !text || !messageId) {
      recordDebugLog({
        level: "warn",
        event: "whatsapp_message_skipped_missing_data",
        data: {
          messageId,
          phone,
          hasText: Boolean(text),
          hasLocation: Boolean(location),
        },
      });
      return;
    }

    const timestamp = getMessageTimestamp(message);
    const conversationMessage = await recordConversationMessage({
      filePath: this.config.conversationStoreFile,
      phone,
      text,
      messageId,
      direction,
      timestamp,
      type: location ? "location" : "text",
      latitude: location?.latitude,
      longitude: location?.longitude,
      address: location?.address ?? location?.name,
      senderPhone: senderPhone ?? undefined,
      senderName: senderName || undefined,
    });
    recordDebugLog({
      event: "conversation_message_recorded",
      data: { messageId, phone, direction, timestamp },
    });
    if (direction === "outbound") {
      return;
    }

    if (isGroup) {
      if (!this.isDefaultConnection) {
        await dispatchWebhookEvent({
          filePath: this.config.webhookSubscriptionsFile,
          logger: this.logger,
          event: "message.received",
          payload: {
            event: "message.received",
            eventId: randomUUID(),
            provider: "baileys",
            connectionId: this.connectionId,
            businessId: this.businessId,
            occurredAt: timestamp,
            message: conversationMessage,
          },
        });
      }
      return;
    }

    if (location && this.isDefaultConnection) {
      return;
    }

    if (!this.isDefaultConnection) {
      const skipAutoReply = await dispatchWebhookEvent({
        filePath: this.config.webhookSubscriptionsFile,
        logger: this.logger,
        event: "message.received",
        payload: {
          event: "message.received",
          eventId: randomUUID(),
          provider: "baileys",
          connectionId: this.connectionId,
          businessId: this.businessId,
          occurredAt: timestamp,
          message: conversationMessage,
        },
      });
      if (skipAutoReply) {
        recordDebugLog({
          event: "taku_bot_reply_skipped_drivers_test_phone",
          data: {
            messageId,
            phone,
            connectionId: this.connectionId,
            businessId: this.businessId,
          },
        });
        return;
      }
      recordDebugLog({
        event: "transport_only_message_received_dispatched",
        data: {
          messageId,
          phone,
          connectionId: this.connectionId,
          businessId: this.businessId,
          type: location ? "location" : "text",
        },
      });

      if (location) {
        return;
      }

      if (!this.desiredActive) {
        recordDebugLog({
          event: "taku_bot_reply_skipped_inactive",
          data: {
            messageId,
            phone,
            connectionId: this.connectionId,
            businessId: this.businessId,
          },
        });
        return;
      }

      const botConfig = await getTakuConnectionBotConfig({
        config: this.config,
        logger: this.logger,
        connectionId: this.connectionId,
        businessId: this.businessId,
      });
      const assignedBot = botConfig?.bot ?? null;

      if (!assignedBot) {
        recordDebugLog({
          event: "taku_bot_reply_skipped_no_assignment",
          data: {
            messageId,
            phone,
            connectionId: this.connectionId,
            businessId: this.businessId,
          },
        });
        return;
      }

      const activeSchedule = botConfig?.waConnection?.activeSchedule ?? null;
      if (!isTakuScheduleActive(activeSchedule)) {
        recordDebugLog({
          event: "taku_bot_reply_skipped_schedule_inactive",
          data: {
            messageId,
            phone,
            connectionId: this.connectionId,
            businessId: this.businessId,
            botId: assignedBot.id,
            activeSchedule,
          },
        });
        return;
      }

      const priorMessages = (
        await listConversationMessages({
          filePath: this.config.conversationStoreFile,
          phone,
          limit: 13,
        })
      )
        .filter((historyMessage) => historyMessage.id !== messageId)
        .slice(0, 12)
        .reverse();
      const botReply = await createBotReply({
        config: this.config,
        logger: this.logger,
        payload: {
          instructions: assignedBot.instructions,
          phone,
          message: {
            id: `${this.connectionId}:${messageId}`,
            text,
            timestamp,
          },
          history: priorMessages.map((historyMessage) => ({
            role: historyMessage.direction === "inbound" ? "user" : "assistant",
            text: historyMessage.text,
            timestamp: historyMessage.timestamp,
          })),
        },
      });

      if (!botReply?.shouldSend) {
        recordDebugLog({
          event: "taku_bot_reply_not_sent",
          data: {
            messageId,
            phone,
            connectionId: this.connectionId,
            botId: assignedBot.id,
          },
        });
        return;
      }

      const replyMessageId = await this.sendTextMessage({
        phone,
        text: botReply.text,
      });
      await recordConversationMessage({
        filePath: this.config.conversationStoreFile,
        phone,
        text: botReply.text,
        messageId: replyMessageId,
        direction: "outbound",
        timestamp: new Date().toISOString(),
      });
      recordDebugLog({
        event: "taku_bot_reply_sent",
        data: {
          inboundMessageId: messageId,
          replyMessageId,
          phone,
          connectionId: this.connectionId,
          botId: assignedBot.id,
        },
      });
      return;
    }

    const testPhone = await isAutoresponseTestPhone({
      filePath: this.config.autoresponseTestPhonesFile,
      phone,
    });

    if (!this.desiredActive && !testPhone) {
      this.logger.info(
        { remoteJid, messageId },
        "recorded inbound WhatsApp message without autoresponse because service is inactive",
      );
      recordDebugLog({
        event: "autoresponse_skipped_inactive",
        data: { messageId, phone },
      });
      return;
    }

    if (!this.desiredActive && testPhone) {
      recordDebugLog({
        event: "autoresponse_test_phone_bypass",
        data: { messageId, phone },
      });
    }

    await recordInboundContact({
      filePath: this.config.inboundContactsStoreFile,
      phone,
      text,
      messageId,
      receivedAt: timestamp,
    });

    try {
      this.logger.info(
        { phone, messageId },
        "requesting bot-service WhatsApp autoresponse",
      );
      const priorMessages = (
        await listConversationMessages({
          filePath: this.config.conversationStoreFile,
          phone,
          limit: 13,
        })
      )
        .filter((historyMessage) => historyMessage.id !== messageId)
        .slice(0, 12)
        .reverse();
      const botReply = await createBotReply({
        config: this.config,
        logger: this.logger,
        payload: {
          phone,
          message: {
            id: messageId,
            text,
            timestamp,
          },
          history: priorMessages.map((historyMessage) => ({
            role: historyMessage.direction === "inbound" ? "user" : "assistant",
            text: historyMessage.text,
            timestamp: historyMessage.timestamp,
          })),
        },
      });

      if (!botReply?.shouldSend) {
        this.logger.info(
          { phone, messageId },
          "bot-service did not return a sendable WhatsApp reply",
        );
        recordDebugLog({
          event: "bot_reply_not_sent",
          data: { messageId, phone },
        });
      } else {
        const replyMessageId = await this.sendTextMessage({
          phone,
          text: botReply.text,
        });
        recordDebugLog({
          event: "bot_reply_sent",
          data: { messageId, phone, replyMessageId },
        });
        this.logger.info(
          { phone, messageId, replyMessageId },
          "sent bot-service WhatsApp reply",
        );
      }
    } catch (error) {
      this.logger.error(
        { err: error, phone, messageId },
        "failed to send bot-service WhatsApp reply",
      );
      recordDebugLog({
        level: "error",
        event: "bot_reply_send_failed",
        data: {
          messageId,
          phone,
          error: error instanceof Error ? error.message : String(error),
        },
      });
    }

    const existingRecord = await getRegistryRecord(
      this.config.registryStoreFile,
      phone,
    );
    const campaignKey =
      getCampaignForPhone(phone) ?? existingRecord?.campaignKey ?? null;
    const payload = {
      phone,
      text,
      messageId,
      timestamp,
      source: "baileys" as const,
      campaignKey,
    };

    const registryRecord = await activateRegistry({
      filePath: this.config.registryStoreFile,
      phone,
      campaignKey: payload.campaignKey,
    });
    if (registryRecord) {
      await activateDummyRegistry({
        baseUrl: this.config.dummyRegistryApiUrl,
        logger: this.logger,
        record: registryRecord,
      });
    }

    try {
      await notifySubscriptionReply(this.config, this.logger, payload);
      this.logger.info(
        { phone, messageId },
        "forwarded WhatsApp reply to main backend",
      );
    } catch (error) {
      this.logger.error(
        { err: error, phone, messageId },
        "failed to forward WhatsApp reply",
      );
    }

    await dispatchWebhookEvent({
      filePath: this.config.webhookSubscriptionsFile,
      logger: this.logger,
      event: "message.received",
      payload: {
        event: "message.received",
        provider: "baileys",
        message: conversationMessage,
      },
    });
  }

  private getPhoneFromRemoteJid(remoteJid: string): string | null {
    return (
      phoneFromWhatsAppJid(remoteJid) ?? this.phoneByLid.get(remoteJid) ?? null
    );
  }

  // Lives in the auth folder: it belongs to this session and goes away when
  // the session is reset (messages from an old session cannot be re-sent).
  private getRetryStore(): MessageRetryStore {
    this.retryStore ??= openMessageRetryStore(
      join(this.config.whatsappAuthDir, "messages.sqlite"),
    );
    return this.retryStore;
  }

  private closeRetryStore(): void {
    this.retryStore?.close();
    this.retryStore = null;
  }

  private rememberMessage(messageId: string, message: proto.IMessage): void {
    try {
      this.getRetryStore().save(
        messageId,
        proto.Message.encode(message).finish(),
      );
    } catch (error) {
      // Never fail a send because the retry copy could not be written.
      this.logger.warn(
        { err: error, messageId },
        "could not store message for retries",
      );
    }
  }

  private loadRememberedMessage(messageId: string): proto.IMessage | undefined {
    try {
      const stored = this.getRetryStore().get(messageId);
      return stored ? proto.Message.decode(stored) : undefined;
    } catch (error) {
      this.logger.warn(
        { err: error, messageId },
        "could not load message for a retry request",
      );
      return undefined;
    }
  }
}
