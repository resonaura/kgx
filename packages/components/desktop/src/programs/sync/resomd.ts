/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { resolveProxiedUrl } from './proxy.js';

/**
 * ResoMD Cloud REST API client matching the verified `resonaura/resomd` NestJS API contract:
 * - Auth: `Authorization: Bearer <token>` or `rsnra_session` cookie (`credentials: 'include'`)
 * - `GET /v1/files/tree` -> recursive `ResoMdTreeNode[]`
 * - `GET /v1/files/document/:id` -> `ResoMdDocument`
 * - `POST /v1/files/document` -> create document `{ title, content, folderId? }`
 * - `PUT /v1/files/document/:id` -> update document `{ title?, content?, folderId? }`
 * - `POST /v1/files/folder` -> create folder `{ name, parentId? }`
 */

export interface ResoMdConfig {
  readonly serverUrl: string;
  /** Optional JWT bearer token (when omitted, relies on `rsnra_session` browser cookie). */
  readonly token?: string;
  readonly proxyUrl?: string;
  readonly fetchFn?: typeof fetch;
}

export interface ResoMdTreeNode {
  readonly id: string;
  readonly name: string;
  readonly type: 'folder' | 'document';
  readonly parentId?: string | null;
  readonly updatedAt?: string;
  readonly children?: readonly ResoMdTreeNode[];
}

export interface ResoMdDocument {
  readonly id: string;
  readonly title: string;
  readonly content: string;
  readonly folderId?: string | null;
  readonly updatedAt?: string;
  readonly createdAt?: string;
}

export interface ResoMdFlatDocument {
  readonly id: string;
  readonly title: string;
  readonly folderName: string;
  readonly content: string;
  readonly updatedAt: number;
}

const normalizeApiBase = (url: string): string => {
  const trimmed = url.trim().replace(/\/+$/, '');
  return trimmed.endsWith('/v1') ? trimmed : `${trimmed}/v1`;
};

export class ResoMdClient {
  readonly apiBase: string;
  private readonly token: string | undefined;
  private readonly proxyUrl: string | undefined;
  private readonly fetchFn: typeof fetch;

  constructor(config: ResoMdConfig) {
    this.apiBase = normalizeApiBase(config.serverUrl);
    this.token = config.token?.trim() || undefined;
    this.proxyUrl = config.proxyUrl;
    this.fetchFn = config.fetchFn ?? globalThis.fetch.bind(globalThis);
  }

  private async requestJson<T>(path: string, init?: RequestInit): Promise<T> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(init?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
    };
    const res = await this.fetchFn(resolveProxiedUrl(`${this.apiBase}${path}`, this.proxyUrl), {
      ...init,
      headers: { ...headers, ...init?.headers },
      credentials: this.token ? 'same-origin' : 'include',
    });
    if (!res.ok) {
      throw new Error(`ResoMD request failed (${res.status} ${res.statusText}) on ${path}`);
    }
    return (await res.json()) as T;
  }

  /** Fetches the full hierarchical folder + document tree (`GET /v1/files/tree`). */
  async getTree(): Promise<readonly ResoMdTreeNode[]> {
    const raw = await this.requestJson<
      | readonly ResoMdTreeNode[]
      | { readonly tree?: readonly ResoMdTreeNode[]; readonly items?: readonly ResoMdTreeNode[] }
    >('/files/tree');
    if (Array.isArray(raw)) return raw;
    const obj = raw as {
      readonly tree?: readonly ResoMdTreeNode[];
      readonly items?: readonly ResoMdTreeNode[];
    };
    return obj.tree ?? obj.items ?? [];
  }

  /** Reads a single ResoMD Markdown document (`GET /v1/files/document/:id`). */
  async getDocument(id: string): Promise<ResoMdDocument> {
    return this.requestJson<ResoMdDocument>(`/files/document/${encodeURIComponent(id)}`);
  }

  /** Creates a new document (`POST /v1/files/document`). */
  async createDocument(input: {
    readonly title: string;
    readonly content: string;
    readonly folderId?: string | null;
  }): Promise<ResoMdDocument> {
    return this.requestJson<ResoMdDocument>('/files/document', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  /** Updates an existing document (`PUT /v1/files/document/:id`). */
  async updateDocument(
    id: string,
    input: {
      readonly title?: string;
      readonly content?: string;
      readonly folderId?: string | null;
    },
  ): Promise<ResoMdDocument> {
    return this.requestJson<ResoMdDocument>(`/files/document/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  }

  /** Creates a folder (`POST /v1/files/folder`). */
  async createFolder(name: string, parentId?: string | null): Promise<ResoMdTreeNode> {
    return this.requestJson<ResoMdTreeNode>('/files/folder', {
      method: 'POST',
      body: JSON.stringify({ name, ...(parentId ? { parentId } : {}) }),
    });
  }

  /** Walks the tree and loads every document for one-click sync into Notes. */
  async pullAllDocuments(): Promise<readonly ResoMdFlatDocument[]> {
    const tree = await this.getTree();
    const targets: { readonly id: string; readonly name: string; readonly folder: string }[] = [];
    const walk = (nodes: readonly ResoMdTreeNode[], folder: string): void => {
      for (const node of nodes) {
        if (node.type === 'folder') {
          walk(node.children ?? [], node.name);
        } else {
          targets.push({ id: node.id, name: node.name, folder });
        }
      }
    };
    walk(tree, 'ResoMD');

    const docs: ResoMdFlatDocument[] = [];
    for (const target of targets) {
      const doc = await this.getDocument(target.id);
      const parsedTime = doc.updatedAt ? Date.parse(doc.updatedAt) : Number.NaN;
      docs.push({
        id: doc.id,
        title: doc.title || target.name,
        folderName: target.folder,
        content: doc.content,
        updatedAt: Number.isFinite(parsedTime) ? parsedTime : Date.now(),
      });
    }
    return docs;
  }
}
