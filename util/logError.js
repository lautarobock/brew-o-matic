/**
 * Para operaciones de Mongo que no esperan respuesta:
 *
 *   recipe.save().catch(logError('Error guardando receta'));
 *
 * Sin catch, desde Node 15 un error ahi termina el proceso y corta el sitio.
 */
module.exports = function logError(message) {
    return function(err) {
        console.log(message + ':', err.message);
    };
};
