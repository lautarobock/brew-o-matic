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
        var EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        // Si entro desde la app mobile puede no tener email: se lo pedimos.
        $scope.needsEmail = !$rootScope.user.email;
        $scope.form = { email: '', password: '', confirm: '' };
        $scope.saving = false;
        $scope.error = '';

        $scope.passwordsMatch = function() {
            return $scope.form.password === $scope.form.confirm;
        };

        $scope.emailValid = function() {
            return !$scope.needsEmail || EMAIL_REGEX.test($scope.form.email || '');
        };

        $scope.canSubmit = function() {
            return !$scope.saving &&
                $scope.emailValid() &&
                $scope.form.password.length >= MIN_LENGTH &&
                $scope.passwordsMatch();
        };

        $scope.submit = function() {
            if (!$scope.canSubmit()) return;
            $scope.saving = true;
            $scope.error = '';

            var data = { password: $scope.form.password };
            if ($scope.needsEmail) data.email = $scope.form.email;

            User.updatePassword(data, function(user) {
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
