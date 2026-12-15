(function() {

    var index = angular.module('login',['calculator']);

    index.run(function($rootScope) {
        
        $rootScope.loginSuccess = false;
        
    });
 
    index.controller("LoginController",function($scope,$rootScope,User,Notification,notificationData,pushListener,CalculatorPopup) {
        
        $scope.openCalcPopup = function() {
            CalculatorPopup.open();
        };

        /**
         * Punto unico de entrada luego de cualquier login (Google, password,
         * app mobile). Persiste el usuario para que un F5 no vuelva a pedir
         * login. Si todavia no tiene contraseña, index.html muestra la
         * pantalla de registro (RegisterCtrl) en lugar de la app.
         */
        function afterLogin(user) {
            $rootScope.loginSuccess = true;
            $rootScope.loginError = '';
            $rootScope.user = user;
            localStorage.setItem('bomuser', JSON.stringify(user));
        }

        function loginFailed(message) {
            $rootScope.loginSuccess = true;
            $rootScope.loginError = message;
        }

        function errorMessage(response, fallback) {
            return (response && response.data && response.data.error) || fallback;
        }

        $scope.$on('g+login',function(event,authResult) {
            if ( authResult && authResult.credential ) {
                // Google Identity Services: el backend valida el token con Google
                User.loginGoogle({ credential: authResult.credential }, afterLogin, function(response) {
                    loginFailed(errorMessage(response, 'No pudimos iniciar sesión con Google'));
                });
            } else if ( authResult && authResult.googleId ) {
                // Login interno de la app mobile (en un iframe)
                User.getByGoogleId({
                    id: authResult.googleId,
                    name: authResult.name,
                    email: authResult.email
                }, afterLogin, function(response) {
                    loginFailed(errorMessage(response, 'No pudimos iniciar sesión'));
                });
            } else if ( authResult && authResult.error ) {
                console.log('There was an error: ' + authResult.error);
                loginFailed(authResult.error);
                $rootScope.$apply();
            } else {
                $rootScope.loginSuccess = true;
                $rootScope.$apply();
            }
        });

        notificationData.listener = function() {
            $scope.notificationClass = '';
            $scope.notificationCount = 0;
        };

        notificationData.updateListener = function() {
            $scope.findNotificationsCount();
        };
                
        $scope.notificationClass = '';
        $scope.notificationCount = 0;

        $scope.$watch('user',function(user) {
            if (user) {
                $scope.findNotificationsCount();
                //setInterval($scope.findNotificationsCount,60*1000);
                pushListener.on("NOTIFICATION_ADD_" + user._id, function(data) {
                    console.log("INFO","New Notification (Count)", data);
                    $scope.findNotificationsCount();
                });
            }
        });

        $scope.findNotificationsCount = function() {
            console.log("Actualizacion notificaciones");
            Notification.findNews(function(nots) {
                $scope.notificationCount = nots.length;
                $scope.notificationClass = nots.length != 0 ? 'gt-notificaction-count-alert' : '';
            });
        };            
        
        $scope.disconnectUser = function() {
            $rootScope.user = null;
            $rootScope.loginSuccess = false;
            localStorage.removeItem('bomuser');
            // $rootScope.$apply();
            window.location.reload();
        };


    });

})();