export type BankeizCheckout = Readonly<{
    sessionId: string;
    amountUsdCents: string;
    clientSecret: string;
    embedUrl: string;
}>;
export declare function embeddedCheckoutOptions(origin: string): {
    readonly uiMode: "embedded";
    readonly embedOrigin: string;
};
/** Pass the checkout from Connect or an open session read. Project only transient form inputs. */
export declare function readBankeizCheckout(input: unknown, origin: string): BankeizCheckout;
export declare function mountBankeizCheckout(target: HTMLElement, input: BankeizCheckout, events: {
    onReady?(): void;
    onCheck(sessionId: string): void;
    onError(): void;
}): () => void;
