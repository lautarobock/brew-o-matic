/**
 * Paginas que se abren desde los mails: /confirmar-cuenta/ y
 * /recuperar-contrasena/. No usan Angular ni recursos externos, para que el
 * token de la URL no llegue a terceros. No va en el bundle all.js.
 */
(function() {
    var button = document.getElementById('submit');
    var error = document.getElementById('error');
    var form = document.getElementById('form');

    function showError(message, canRetry) {
        error.textContent = message;
        error.hidden = false;
        button.disabled = false;
        if (!canRetry) form.className += ' hidden';
    }

    /**
     * Al enviar el formulario manda { token } mas lo que devuelva getData() a
     * `url`. Si getData() devuelve un string, lo muestra como error.
     */
    window.authPage = function(url, getData) {
        var token = window.location.hash.slice(1);
        if (!token) {
            showError('El link está incompleto. Abrilo de nuevo desde el mail que te mandamos.', false);
            return;
        }

        form.addEventListener('submit', function(event) {
            event.preventDefault();
            var data = getData();
            if (typeof data === 'string') return showError(data, true);
            data.token = token;
            button.disabled = true;
            error.hidden = true;

            var xhr = new XMLHttpRequest();
            xhr.open('POST', url);
            xhr.setRequestHeader('Content-Type', 'application/json');
            xhr.onload = function() {
                var response = {};
                try { response = JSON.parse(xhr.responseText); } catch (e) {}
                if (xhr.status === 200) {
                    // Igual que en LoginController: deja la sesion iniciada
                    localStorage.setItem('bomuser', JSON.stringify(response));
                    window.location.replace('/');
                } else {
                    showError(response.error || 'Hubo un problema. Intentá nuevamente.', xhr.status >= 500);
                }
            };
            xhr.onerror = function() {
                showError('No pudimos conectarnos. Revisá tu conexión e intentá nuevamente.', true);
            };
            xhr.send(JSON.stringify(data));
        });
    };
})();
