(() => {
    const form = document.querySelector("#ingreso");
    const message = document.querySelector("#estado-acceso");
    const home = "index.html";

    function createClient() {
        const config = window.DULCE_CONFIG;
        if (!config || !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(config.projectUrl)
                || !/^sb_publishable_[\w-]+$/.test(config.publishableKey)) {
            throw new Error("Completá la Project URL y la Publishable key en config.local.js.");
        }
        if (!window.supabase) throw new Error("Falta el SDK local. Ejecutá npm ci desde desarrollo.");
        const storage = {
            getItem: key => sessionStorage.getItem(key) ?? localStorage.getItem(key),
            setItem(key, value) {
                const persist = localStorage.getItem("dulce-recordarme") === "si";
                (persist ? sessionStorage : localStorage).removeItem(key);
                (persist ? localStorage : sessionStorage).setItem(key, value);
            },
            removeItem(key) { sessionStorage.removeItem(key); localStorage.removeItem(key); }
        };
        return window.supabase.createClient(config.projectUrl, config.publishableKey, {
            auth: { storage, detectSessionInUrl: Boolean(form) }
        });
    }

    if (form) {
        const submit = form.querySelector("button");
        const remember = form.querySelector("[type=checkbox]");
        const email = form.querySelector("[type=email]");
        const recovery = document.querySelector("#nueva-clave");
        const redirectTo = location.origin + location.pathname;
        const fragment = new URLSearchParams(location.hash.slice(1));
        const params = new URLSearchParams(location.search);
        const callback = fragment.has("access_token");
        const invalidLink = () => {
            history.replaceState(null, "", location.pathname);
            message.textContent = "El enlace venció o no es válido. Solicitá uno nuevo.";
        };
        if ([fragment, params].some(part => part.has("error") || part.has("error_code"))) {
            invalidLink();
        }
        let client;
        try { client = createClient(); } catch (error) {
            message.textContent = error.message;
            form.querySelectorAll("button").forEach(button => { button.disabled = true; });
            return;
        }
        if (callback) {
            client.auth.initialize().then(({ error }) => {
                if (error) invalidLink();
            }).catch(invalidLink);
        }
        client.auth.onAuthStateChange((event, session) => {
            if (event === "SIGNED_IN" && session && callback && fragment.get("type") === "signup") {
                location.replace("presupuestos.html");
            }
            if (session && (event === "PASSWORD_RECOVERY" ||
                (event === "SIGNED_IN" && callback && fragment.get("type") === "invite"))) {
                message.textContent = "Elegí una nueva contraseña de al menos 8 caracteres.";
                form.hidden = true;
                recovery.hidden = false;
                recovery.querySelector("input").focus();
            }
        });
        document.querySelector("#recuperar").onclick = async event => {
            if (!email.reportValidity()) return;
            const button = event.currentTarget;
            button.disabled = true;
            try {
                const { error } = await client.auth.resetPasswordForEmail(email.value.trim(), { redirectTo });
                message.textContent = error ? "No se pudo solicitar el enlace." : "Si la cuenta existe, recibirás un enlace por correo.";
            } catch {
                message.textContent = "Revisá la conexión e intentá nuevamente.";
            } finally { button.disabled = false; }
        };
        recovery.onsubmit = async event => {
            event.preventDefault();
            const button = recovery.querySelector("button");
            button.disabled = true;
            try {
                const { error } = await client.auth.updateUser({ password: recovery.querySelector("input").value });
                if (error) { message.textContent = "No se pudo actualizar la contraseña."; return; }
                location.replace("presupuestos.html");
            } catch {
                message.textContent = "Revisá la conexión e intentá nuevamente.";
            } finally { button.disabled = false; }
        };
        remember.checked = localStorage.getItem("dulce-recordarme") === "si";
        form.addEventListener("submit", async event => {
            event.preventDefault();
            submit.disabled = true;
            try {
                localStorage.setItem("dulce-recordarme", remember.checked ? "si" : "no");
                const credentials = {
                    email: form.querySelector("[type=email]").value.trim(),
                    password: form.querySelector("[type=password]").value
                };
                if (event.submitter?.id === "registro") {
                    const { data, error } = await client.auth.signUp({ ...credentials, options: { emailRedirectTo: redirectTo } });
                    if (error) throw new Error("No se pudo crear la cuenta. Revisá los datos e intentá nuevamente.");
                    if (!data.session) {
                        message.textContent = "Revisá tu correo para confirmar el registro.";
                        submit.disabled = false;
                        return;
                    }
                } else {
                    const { error } = await client.auth.signInWithPassword(credentials);
                    if (error) throw new Error("No se pudo ingresar. Revisá el correo, la contraseña y la conexión.");
                }
                location.replace("presupuestos.html");
            } catch (error) {
                message.textContent = error.message;
                submit.disabled = false;
            }
        });
        try {
            if (!window.DULCE_CONFIG?.projectUrl) throw new Error("Completá config.local.js para habilitar el ingreso.");
            submit.disabled = false;
        } catch (error) {
            message.textContent = error.message;
        }
        return;
    }

    async function openSection() {
        const client = createClient();
        let revision = 0;
        let owner;
        window.addEventListener("pagehide", event => {
            if (event.persisted) {
                revision++;
                document.documentElement.hidden = true;
            }
        });
        window.addEventListener("pageshow", async event => {
            if (!event.persisted) return;
            if (!owner) return location.reload();
            const current = revision;
            try {
                const result = await client.auth.getUser();
                if (current !== revision) return;
                if (result.error || result.data.user?.id !== owner) return location.replace(home);
                document.documentElement.hidden = false;
            } catch {
                if (current === revision) location.replace(home);
            }
        });
        const { data, error } = await client.auth.getUser();
        if (revision) return;
        if (error || !data.user) throw new Error("Sesión requerida");
        client.auth.onAuthStateChange(event => {
            if (event === "SIGNED_OUT") {
                revision++;
                owner = null;
                document.documentElement.hidden = true;
                location.replace(home);
            }
        });
        const logout = document.querySelector("#salir");
        logout.addEventListener("click", async () => {
            logout.disabled = true;
            try {
                const { error } = await client.auth.signOut({ scope: "local" });
                if (error) throw error;
            } catch {
                logout.disabled = false;
                logout.textContent = "Reintentar cierre de sesión";
            }
        });
        document.documentElement.hidden = false;
        owner = data.user.id;
        document.dispatchEvent(new CustomEvent("dulce:sesion", { detail: client }));
    }
    openSection().catch(() => location.replace(home));
})();
