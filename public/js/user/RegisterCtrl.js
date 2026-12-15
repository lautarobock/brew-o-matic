(function() {

    var login = angular.module('login');

    /**
     * Pantalla "Completá tu registro": se muestra luego de entrar con Google
     * cuando el usuario todavia no tiene contraseña. Reemplaza al viejo
     * alert()/prompt(). La contraseña permite seguir entrando cuando se
     * retire el login con Google.
     */
    login.controller('RegisterCtrl', function($scope, $rootScope, User) {

        var MIN_LENGTH = 6;

        $scope.minLength = MIN_LENGTH;
        $scope.form = { password: '', confirm: '' };
        $scope.saving = false;
        $scope.error = '';

        $scope.passwordsMatch = function() {
            return $scope.form.password === $scope.form.confirm;
        };

        $scope.canSubmit = function() {
            return !$scope.saving &&
                $scope.form.password.length >= MIN_LENGTH &&
                $scope.passwordsMatch();
        };

        $scope.submit = function() {
            if (!$scope.canSubmit()) return;
            $scope.saving = true;
            $scope.error = '';

            User.updatePassword({ password: $scope.form.password }, function(user) {
                $scope.saving = false;
                $rootScope.user = user;
                localStorage.setItem('bomuser', JSON.stringify(user));
            }, function(response) {
                $scope.saving = false;
                $scope.error = (response && response.data && response.data.error) ||
                    'No pudimos guardar tu contraseña. Intentá nuevamente.';
            });
        };

        $scope.logout = function() {
            localStorage.removeItem('bomuser');
            window.location.reload();
        };
    });

})();
