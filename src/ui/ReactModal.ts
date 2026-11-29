import * as React from "react";
import { createRoot, Root } from "react-dom/client";
import { App, Modal } from "obsidian";

type RenderCallback = (
    close: () => void
) => Promise<ReturnType<typeof React.createElement>>;

export default class ReactModal extends Modal {
    onOpenCallback: RenderCallback;
    private root: Root | null = null;
    private isOpen = false;

    constructor(app: App, onOpenCallback: RenderCallback) {
        super(app);
        this.onOpenCallback = onOpenCallback;
    }

    async onOpen() {
        this.isOpen = true;
        const element = await this.onOpenCallback(() => this.close());
        // The modal may have been closed while the content was loading.
        if (!this.isOpen) {
            return;
        }
        this.root = createRoot(this.contentEl);
        this.root.render(element);
    }

    onClose() {
        this.isOpen = false;
        this.root?.unmount();
        this.root = null;
        this.contentEl.empty();
    }
}
