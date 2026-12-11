export interface paths {
    "/api/v1/conversations/{conversationId}/read": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Mark messages up to seq as read */
        put: operations["read"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/message-reports": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List reports (branch admin: own branch; super admin: all) */
        get: operations["list"];
        put?: never;
        /** Report a message of a conversation I take part in */
        post: operations["file"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/message-reports/{reportId}/close": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Close a report */
        post: operations["close"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/conversations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** My conversations, most recent message first */
        get: operations["list_1"];
        put?: never;
        /** Open the conversation with a student or teacher (or get the existing one) */
        post: operations["open"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/conversations/{conversationId}/messages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Messages: latest, older (beforeSeq) or newer plus changed (afterSeq, updatedSince) */
        get: operations["listMessages"];
        put?: never;
        /** Send a text message */
        post: operations["send"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/conversations/{conversationId}/messages/photo": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Send a photo with an optional caption (JPEG, PNG or WebP, 10 MB at most) */
        post: operations["sendPhoto"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/chat/tickets": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Get a one-time ticket to open the chat WebSocket */
        post: operations["issue"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/conversations/{conversationId}/messages/{messageId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete my message (the record is kept for audit) */
        delete: operations["delete"];
        options?: never;
        head?: never;
        /** Edit my message (within the edit window) */
        patch: operations["edit"];
        trace?: never;
    };
    "/api/v1/message-reports/{reportId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get a report with the reported message */
        get: operations["get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/message-reports/{reportId}/messages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read the reported conversation, including deleted and edited content */
        get: operations["messages"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/conversations/{conversationId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get one of my conversations */
        get: operations["get_1"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/conversations/{conversationId}/messages/{messageId}/photo": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The photo of a message; never cached */
        get: operations["photo"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        MarkReadRequest: {
            /** Format: int64 */
            seq?: number;
        };
        FileReportRequest: {
            /** Format: uuid */
            messageId: string;
            reason: string;
        };
        AuditEditResponse: {
            previousContent?: string;
            /** Format: date-time */
            editedAt?: string;
        };
        AuditMessageResponse: {
            /** Format: uuid */
            id?: string;
            /** Format: int64 */
            seq?: number;
            /** Format: uuid */
            senderId?: string;
            /** @enum {string} */
            type?: "TEXT" | "PHOTO";
            content?: string;
            /** Format: uuid */
            fileId?: string;
            /** Format: date-time */
            sentAt?: string;
            /** Format: date-time */
            editedAt?: string;
            deleted?: boolean;
            /** Format: date-time */
            deletedAt?: string;
            edits?: components["schemas"]["AuditEditResponse"][];
        };
        PartyResponse: {
            /** Format: uuid */
            id?: string;
            firstName?: string;
            lastName?: string;
        };
        ReportResponse: {
            /** Format: uuid */
            id?: string;
            /** @enum {string} */
            status?: "OPEN" | "CLOSED";
            /** Format: uuid */
            messageId?: string;
            /** Format: uuid */
            conversationId?: string;
            /** Format: uuid */
            branchId?: string;
            reporter?: components["schemas"]["PartyResponse"];
            sender?: components["schemas"]["PartyResponse"];
            reason?: string;
            /** Format: date-time */
            createdAt?: string;
            /** Format: uuid */
            reviewedBy?: string;
            /** Format: date-time */
            reviewedAt?: string;
            resolutionNote?: string;
            message?: components["schemas"]["AuditMessageResponse"];
        };
        CloseReportRequest: {
            resolutionNote?: string;
        };
        OpenConversationRequest: {
            /** Format: uuid */
            participantId: string;
        };
        ConversationResponse: {
            /** Format: uuid */
            id?: string;
            otherParticipant?: components["schemas"]["ParticipantResponse"];
            /** Format: int64 */
            lastSeq?: number;
            /** Format: int64 */
            lastReadSeq?: number;
            /** Format: int64 */
            otherLastReadSeq?: number;
            /** Format: int64 */
            unreadCount?: number;
            /** Format: date-time */
            lastMessageAt?: string;
            lastMessage?: components["schemas"]["LastMessageResponse"];
        };
        LastMessageResponse: {
            /** Format: int64 */
            seq?: number;
            /** Format: uuid */
            senderId?: string;
            /** @enum {string} */
            type?: "TEXT" | "PHOTO";
            preview?: string;
            deleted?: boolean;
            /** Format: date-time */
            sentAt?: string;
        };
        ParticipantResponse: {
            /** Format: uuid */
            id?: string;
            firstName?: string;
            lastName?: string;
            /** @enum {string} */
            role?: "STUDENT" | "TEACHER";
            active?: boolean;
        };
        SendMessageRequest: {
            content?: string;
        };
        MessageResponse: {
            /** Format: uuid */
            id?: string;
            /** Format: uuid */
            conversationId?: string;
            /** Format: int64 */
            seq?: number;
            /** Format: uuid */
            senderId?: string;
            /** @enum {string} */
            type?: "TEXT" | "PHOTO";
            content?: string;
            /** Format: uuid */
            fileId?: string;
            /** Format: date-time */
            sentAt?: string;
            /** Format: date-time */
            editedAt?: string;
            deleted?: boolean;
            /** Format: date-time */
            updatedAt?: string;
        };
        TicketResponse: {
            ticket?: string;
            /** Format: int64 */
            expiresInSeconds?: number;
        };
        EditMessageRequest: {
            content: string;
        };
        Pageable: {
            /** Format: int32 */
            page?: number;
            /** Format: int32 */
            size?: number;
            sort?: string[];
        };
        PageMetadata: {
            /** Format: int64 */
            size?: number;
            /** Format: int64 */
            number?: number;
            /** Format: int64 */
            totalElements?: number;
            /** Format: int64 */
            totalPages?: number;
        };
        PagedModelReportResponse: {
            content?: components["schemas"]["ReportResponse"][];
            page?: components["schemas"]["PageMetadata"];
        };
        PagedModelConversationResponse: {
            content?: components["schemas"]["ConversationResponse"][];
            page?: components["schemas"]["PageMetadata"];
        };
        MessagePageResponse: {
            messages?: components["schemas"]["MessageResponse"][];
            hasMore?: boolean;
            /** Format: date-time */
            syncedAt?: string;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    read: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                conversationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MarkReadRequest"];
            };
        };
        responses: {
            /** @description No Content */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    list: {
        parameters: {
            query: {
                status?: "OPEN" | "CLOSED";
                pageable: components["schemas"]["Pageable"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["PagedModelReportResponse"];
                };
            };
        };
    };
    file: {
        parameters: {
            query?: never;
            header?: {
                /** @description Optional. Retrying with the same key and body returns the first response instead of creating a duplicate. */
                "Idempotency-Key"?: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FileReportRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ReportResponse"];
                };
            };
        };
    };
    close: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                reportId: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["CloseReportRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ReportResponse"];
                };
            };
        };
    };
    list_1: {
        parameters: {
            query: {
                pageable: components["schemas"]["Pageable"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["PagedModelConversationResponse"];
                };
            };
        };
    };
    open: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["OpenConversationRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ConversationResponse"];
                };
            };
        };
    };
    listMessages: {
        parameters: {
            query?: {
                beforeSeq?: number;
                afterSeq?: number;
                updatedSince?: string;
                limit?: number;
            };
            header?: never;
            path: {
                conversationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["MessagePageResponse"];
                };
            };
        };
    };
    send: {
        parameters: {
            query?: never;
            header?: {
                /** @description Optional. Retrying with the same key and body returns the first response instead of creating a duplicate. */
                "Idempotency-Key"?: string;
            };
            path: {
                conversationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SendMessageRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["MessageResponse"];
                };
            };
        };
    };
    sendPhoto: {
        parameters: {
            query?: {
                content?: string;
            };
            header?: {
                /** @description Optional. Retrying with the same key and body returns the first response instead of creating a duplicate. */
                "Idempotency-Key"?: string;
            };
            path: {
                conversationId: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "multipart/form-data": {
                    /** Format: binary */
                    file: string;
                };
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["MessageResponse"];
                };
            };
        };
    };
    issue: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["TicketResponse"];
                };
            };
        };
    };
    delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                conversationId: string;
                messageId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description No Content */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    edit: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                conversationId: string;
                messageId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EditMessageRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["MessageResponse"];
                };
            };
        };
    };
    get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                reportId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ReportResponse"];
                };
            };
        };
    };
    messages: {
        parameters: {
            query?: {
                beforeSeq?: number;
                limit?: number;
            };
            header?: never;
            path: {
                reportId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["AuditMessageResponse"][];
                };
            };
        };
    };
    get_1: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                conversationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ConversationResponse"];
                };
            };
        };
    };
    photo: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                conversationId: string;
                messageId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": string;
                };
            };
        };
    };
}
