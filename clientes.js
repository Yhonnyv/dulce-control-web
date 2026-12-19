document.addEventListener("dulce:sesion", ({ detail: client }) => {
    const form = document.querySelector("#cliente");
    const name = document.querySelector("#nombre");
    const phone = document.querySelector("#telefono");
    const search = document.querySelector("#buscar");
    const status = document.querySelector("#estado");
    const list = document.querySelector("#clientes");
    let selected = null;
    let rows = [];

    function render() {
        list.replaceChildren();
        for (const row of rows.filter(r => r.nombre.toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase()))) {
            const item = document.createElement("li");
            item.className = "list-group-item";
            item.append(document.createTextNode([row.nombre, row.telefono].filter(Boolean).join(" · ") + " "));
            for (const label of ["Editar", "Archivar"]) {
                const button = document.createElement("button");
                button.type = "button";
                button.className = "btn btn-sm btn-light";
                button.textContent = label;
                button.onclick = async () => {
                    if (label === "Editar") {
                        selected = row.id;
                        name.value = row.nombre;
                        phone.value = row.telefono;
                        name.focus();
                    } else {
                        button.disabled = true;
                        const { error } = await client.from("clientes").update({ archivado: true }).eq("id",row.id).select("id").single();
                        if (error) { status.textContent = "No se pudo archivar."; button.disabled = false; return; }
                        if (selected === row.id) form.reset();
                        await refresh();
                    }
                };
                item.append(button);
            }
            list.append(item);
        }
        if (!list.children.length) list.textContent = "Sin clientes que coincidan.";
    }

    async function refresh() {
        const { data, error } = await client.from("clientes").select("id,nombre,telefono").eq("archivado",false).order("nombre");
        if (error) { status.textContent = "No se pudo cargar el catálogo."; return; }
        rows = data;
        render();
    }
    form.onreset = () => { selected = null; };
    search.oninput = render;
    form.onsubmit = async event => {
        event.preventDefault();
        const save = form.querySelector("button");
        save.disabled = true;
        try {
            const fields = { nombre: name.value.trim(), telefono: phone.value.trim() };
            const table = client.from("clientes");
            const query = selected ? table.update(fields).eq("id",selected) : table.insert(fields);
            const { error } = await query.select("id").single();
            if (error) { status.textContent = "No se pudo guardar. Revisá los datos y la conexión."; return; }
            form.reset();
            status.textContent = "Cliente guardado.";
            await refresh();
        } finally { save.disabled = false; }
    };
    refresh();
}, { once: true });
