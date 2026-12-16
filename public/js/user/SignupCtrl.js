(function() {

    var login = angular.module('login');

    /**
     * "Crear cuenta" con email y contraseña. La cuenta queda activa y con la
     * sesion iniciada; el backend manda un mail para confirmar el email.
     */
    login.controller('SignupCtrl', function($scope, $rootScope, User, alertFactory) {

        var EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        $scope.minLength = 6;
        $scope.form = { name: '', email: $scope.auth.email || '', password: '', confirm: '' };
        $scope.auth.email = '';
        $scope.sending = false;
        $scope.exists = false;
        $scope.error = '';

        $scope.passwordsMatch = function() {
            return $scope.form.password === $scope.form.confirm;
        };

        $scope.emailValid = function() {
            return EMAIL_REGEX.test($scope.form.email || '');
        };

        $scope.canSubmit = function() {
            return !$scope.sending &&
                !!$scope.form.name &&
                $scope.emailValid() &&
                $scope.form.password.length >= $scope.minLength &&
                $scope.passwordsMatch();
        };

        $scope.submit = function() {
            if (!$scope.canSubmit()) return;
            $scope.sending = true;
            $scope.exists = false;
            $scope.error = '';

            User.register({
                name: $scope.form.name,
                email: $scope.form.email,
                password: $scope.form.password
            }, function(user) {
                // Igual que en LoginController: deja la sesion iniciada
                $scope.auth.view = 'login';
                $rootScope.loginSuccess = true;
                $rootScope.loginError = '';
                $rootScope.user = user;
                localStorage.setItem('bomuser', JSON.stringify(user));
                alertFactory.create('success', 'Te mandamos un mail para confirmar tu email. Revisá la carpeta de spam: suele llegar ahí.', '¡Listo, ya tenés tu cuenta!', 15000);
            }, function(response) {
                $scope.sending = false;
                $scope.exists = !!response && response.status === 409;
                $scope.error = (response && response.data && response.data.error) ||
                    'No pudimos crear tu cuenta. Intentá nuevamente.';
            });
        };

        $scope.recover = function() {
            $scope.auth.email = $scope.form.email;
            $scope.auth.view = 'forgot';
        };
    });

})();
